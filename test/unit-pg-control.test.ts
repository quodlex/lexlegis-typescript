import assert from 'node:assert/strict';
import { test } from 'node:test';
import { begin, type PgClient } from '../src/pg.ts';
import { control } from '../src/pgcontrol.ts';

test('DB-3: the control statement rule', () => {
  const cases: [unknown, string | undefined][] = [
    ['BEGIN', 'begin'],
    ['  begin work ;', 'begin'],
    ['Begin\n\tTransaction', 'begin'],
    ['START TRANSACTION;', 'begin'],
    ['COMMIT', 'commit'],
    ['commit work', 'commit'],
    ['COMMIT TRANSACTION', 'commit'],
    ['END', 'commit'],
    ['end work', 'commit'],
    ['END TRANSACTION', 'commit'],
    ['ROLLBACK', 'rollback'],
    ['rollback work', 'rollback'],
    ['ROLLBACK TRANSACTION;', 'rollback'],
    ['ABORT', 'rollback'],
    ['abort work', 'rollback'],
    ['ABORT TRANSACTION', 'rollback'],
    // More words after BEGIN or START TRANSACTION.
    ['BEGIN ISOLATION LEVEL SERIALIZABLE', 'unsupported'],
    ['begin read only', 'unsupported'],
    ['START TRANSACTION READ WRITE', 'unsupported'],
    ['BEGIN DEFERRABLE', 'unsupported'],
    ['COMMIT AND CHAIN', 'unsupported'],
    ['commit and no chain', 'unsupported'],
    // AND CHAIN after each end of a transaction would end the outer transaction.
    ['COMMIT WORK AND CHAIN', 'unsupported'],
    ['END AND CHAIN', 'unsupported'],
    ['end transaction and chain', 'unsupported'],
    ['ROLLBACK AND CHAIN', 'unsupported'],
    ['rollback work and no chain', 'unsupported'],
    ['ABORT AND CHAIN', 'unsupported'],
    ['BEGIN;;', 'begin'],
    ['COMMIT;;', 'commit'],
    ['-- done\nCOMMIT', 'commit'],
    ['/* c */ BEGIN', 'begin'],
    // A control statement next to other statements ends the outer transaction, so it is refused.
    ['INSERT INTO t VALUES (1); COMMIT', 'unsupported'],
    ['insert into t values (1);\n end', 'unsupported'],
    ['SELECT 1; SAVEPOINT a', 'unsupported'],
    ['BEGIN; INSERT INTO t VALUES (1)', 'unsupported'],
    // Savepoint statements.
    ['SAVEPOINT a', 'savepoint'],
    ['release savepoint a', 'savepoint'],
    ['RELEASE a', 'savepoint'],
    ['ROLLBACK TO SAVEPOINT a', 'savepoint'],
    ['rollback work to a', 'savepoint'],
    ['ROLLBACK TRANSACTION TO SAVEPOINT a', 'savepoint'],
    // Not control statements.
    ['SELECT 1', undefined],
    ['beginning', undefined],
    ['COMMITTED', undefined],
    ['PREPARE TRANSACTION \'x\'', undefined],
    // Text in quotes, comments and function bodies is not a statement.
    ["INSERT INTO t VALUES ('; COMMIT')", undefined],
    ['SELECT 1 -- ; COMMIT', undefined],
    ['SELECT "a; commit" FROM t; SELECT 2', undefined],
    ['CREATE FUNCTION f() RETURNS void AS $$ BEGIN PERFORM 1; END $$ LANGUAGE plpgsql; SELECT 1', undefined],
    ['CREATE FUNCTION f() RETURNS void AS $body$ BEGIN PERFORM 1; END $body$ LANGUAGE plpgsql', undefined],
    ['SELECT $1; SELECT $2', undefined],
    // A SQL-standard body, BEGIN ATOMIC ... END, holds its statements and its END: it is one statement.
    ['CREATE FUNCTION f() RETURNS int LANGUAGE sql BEGIN ATOMIC SELECT 1; END', undefined],
    ['create or replace procedure p() language sql begin atomic insert into t values (1); insert into t values (2); end;', undefined],
    ['CREATE PROCEDURE p() LANGUAGE sql BEGIN ATOMIC SELECT 1; END; COMMIT', 'unsupported'],
    ['CREATE FUNCTION f() RETURNS void LANGUAGE sql BEGIN ATOMIC END', undefined],
    ['CREATE FUNCTION f() RETURNS void LANGUAGE sql BEGIN ATOMIC END; COMMIT', 'unsupported'],
    ['SELECT begin atomic FROM t; COMMIT; END', 'unsupported'],
    // A backslash escapes a quote in an E string, so the string does not end there.
    ["SELECT E'\\''; COMMIT; SELECT 'x'", 'unsupported'],
    ["select e'a\\'b; commit'", undefined],
    // $ inside a name does not start a dollar-quoted body.
    ['SELECT a$b$c FROM t; COMMIT; SELECT d$b$e', 'unsupported'],
    ['-- only a comment', undefined],
    // With standard_conforming_strings off, a backslash escapes a quote, and the COMMIT is a statement.
    ["SELECT 'a\\'; SELECT '; COMMIT; SELECT 1 --'", 'unsupported'],
    // Both readings agree: a backslash in a path hides nothing.
    ["SELECT 'C:\\path'; SELECT 1", undefined],
    // PostgreSQL ends a line comment at a carriage return too, so the COMMIT after it is a statement.
    ['SELECT 1; -- x\rCOMMIT', 'unsupported'],
    // Any non-ASCII character is a name character in PostgreSQL: in a dollar-quote tag, and before a `$` or an `E'`.
    ["SELECT $é$ ' $é$; COMMIT; SELECT ' x'", 'unsupported'],
    ['SELECT $é$; COMMIT $é$', undefined],
    ['SELECT a€$t$; COMMIT; SELECT b€$t$', 'unsupported'],
    // PostgreSQL nests block comments: the quote is inside the comment, so the COMMIT after it is a statement.
    ["SELECT /* /* */ ' */; COMMIT; SELECT 1", 'unsupported'],
    ['/* a /* b */ c */ COMMIT', 'commit'],
    ['/* a /* b */ ; COMMIT */ SELECT 1', undefined],
    // START alone, or START WORK, is not a control statement: only START TRANSACTION begins.
    ['START', undefined],
    ['start work', undefined],
    // An E string holds the rest, under both readings, so the COMMIT is text.
    ["select e'a\\'; commit; select '", undefined],
    // Quoted text of several characters, with a statement inside.
    ["SELECT 'a; COMMIT; b'", undefined],
    ['SELECT "a; COMMIT; b"', undefined],
    // Dollar-quoted bodies: an empty tag, a tag of several characters, and a non-ASCII character after the first.
    ['SELECT $$; COMMIT; $$', undefined],
    ['SELECT $ab$; COMMIT; $ab$', undefined],
    ['SELECT $aé$; COMMIT; $aé$', undefined],
    // With standard_conforming_strings off, the string still holds the COMMIT, so both readings agree.
    ["SELECT 'C:\\x; COMMIT; y'", undefined],
    // BEGIN ATOMIC counts only in a CREATE FUNCTION or PROCEDURE at the start of the statement.
    ['select create function begin atomic; commit; end', 'unsupported'],
    // A comment separates words, a quoted text stays a value, and neither ends a statement.
    ['BEGIN/* x */WORK', 'begin'],
    ['SELECT 1 AS x -- c\nCOMMIT', undefined],
    ["COMMIT'x'", undefined],
    ["COMMIT 'x'", undefined],
    // A savepoint word counts only at the start.
    ['SELECT savepoint FROM t', undefined],
    ['', undefined],
    [undefined, undefined],
    [42, undefined],
  ];
  for (const [text, want] of cases) assert.equal(control(text), want, JSON.stringify(text));
});

/** A client with no database: each statement resolves with its first word as the command, unless `fail` gives an error. */
function fakeClient(fail: (text: string) => Error | undefined = () => undefined): PgClient & { sent: string[] } {
  const sent: string[] = [];
  return {
    sent,
    async connect() {},
    async end() {},
    on() {},
    async query(q) {
      const text = typeof q === 'string' ? q : q.text;
      sent.push(text);
      const e = fail(text);
      if (e) throw e;
      return { command: text.split(' ')[0], rowCount: null, rows: [], fields: [] };
    },
  };
}

test('DB-3: BEGIN and COMMIT on a lease resolve with the commands BEGIN and COMMIT', async () => {
  const tx = await begin(fakeClient());
  const c = await tx.pool.connect();
  assert.equal((await c.query('BEGIN')).command, 'BEGIN');
  assert.equal((await c.query('COMMIT')).command, 'COMMIT');
  c.release();
  await tx.rollback();
});

test('DB-5: a query_timeout at COMMIT is an escape, and no further statement is sent', async () => {
  const client = fakeClient((t) => (t === 'RELEASE SAVEPOINT lexlegis_1' ? new Error('Query read timeout') : undefined));
  const tx = await begin(client);
  const c = await tx.pool.connect();
  await c.query('BEGIN');
  const sent = client.sent.length;
  await assert.rejects(c.query('COMMIT'), /^Error: lexlegis\/pg: the outer transaction ended or the connection was lost/);
  assert.equal(client.sent.length, sent + 1);
  c.release();
  await assert.rejects(tx.rollback(), /ended or the connection was lost/);
});

test('DB-3: a query config with a callback is refused, as the callback form is', async () => {
  const client = fakeClient();
  const tx = await begin(client);
  const sent = client.sent.length;
  assert.throws(() => tx.pool.query({ text: 'SELECT 1', callback() {} } as never), /^Error: lexlegis\/pg: pool.query with a callback is not supported/);
  assert.equal(client.sent.length, sent);
  await tx.rollback();
});

test('DB-1: begin refuses a pg.Pool, whose statements can go to other connections outside the transaction', async () => {
  const pool = Object.assign(fakeClient(), { totalCount: 0, idleCount: 0, waitingCount: 0 });
  await assert.rejects(begin(pool), /^Error: lexlegis\/pg: begin needs a new pg.Client, not a pg.Pool/);
  assert.deepEqual(pool.sent, []);
});

test('DB-3: a COMMIT sent before release(err) commits, as on a pg.Pool connection', async () => {
  const client = fakeClient();
  const tx = await begin(client);
  const c = await tx.pool.connect();
  await c.query('BEGIN');
  const committed = c.query('COMMIT');
  c.release(new Error('done'));
  assert.equal((await committed).command, 'COMMIT');
  await tx.rollback();
  assert.deepEqual(client.sent.slice(2), ['SAVEPOINT lexlegis_1', 'RELEASE SAVEPOINT lexlegis_1', 'ROLLBACK TO SAVEPOINT lexlegis_0', 'ROLLBACK']);
});

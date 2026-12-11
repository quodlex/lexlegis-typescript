// Shared parts of the database tests. They run against the PostgreSQL server of test/db/compose.yaml (scripts/db-test.sh).
import assert from 'node:assert/strict';
import { symlinkSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';
import { begin, type Tx } from '../../src/pg.ts';
import { copyFixture, type Project, type Runner } from '../helpers/project.ts';

const url = process.env.DATABASE_URL;
// A missing server fails the tests. They never skip (DB-8).
if (!url) throw new Error('DATABASE_URL is not set: run the database tests with scripts/db-test.sh');
export const dbUrl: string = url;
export const password = 'lexlegis-throwaway';

export function newClient(opts: pg.ClientConfig = {}): pg.Client {
  return new pg.Client({ connectionString: dbUrl, connectionTimeoutMillis: 5000, ...opts });
}

/** A pg.Client that notes the text of each statement that it sends. */
export class RecordingClient extends pg.Client {
  sent: string[] = [];
  override query(...args: any[]): any {
    const q = args[0] as unknown;
    this.sent.push(typeof q === 'string' ? q : String((q as { text?: unknown }).text));
    return (super.query as (...a: unknown[]) => unknown)(...args);
  }
}

export function start(opts: pg.ClientConfig = {}): Promise<Tx> {
  return begin(newClient(opts));
}

/** Runs one statement on its own connection, outside any transaction of the adapter. */
export async function sql(text: string, values?: unknown[]): Promise<any[]> {
  const c = newClient();
  await c.connect();
  try {
    return (await c.query(text, values)).rows;
  } finally {
    await c.end();
  }
}

/** Creates the table `name` (id int primary key, v text) with no row. */
export async function table(name: string): Promise<void> {
  await sql(`DROP TABLE IF EXISTS ${name}`);
  await sql(`CREATE TABLE ${name} (id int PRIMARY KEY, v text)`);
}

/** The ids of `name` as another connection sees them. */
export async function ids(name: string): Promise<number[]> {
  return (await sql(`SELECT id FROM ${name} ORDER BY id`)).map((r: { id: number }) => r.id);
}

/** The ids of `name` as the handle sees them. */
export async function idsIn(tx: Tx, name: string): Promise<number[]> {
  return (await tx.pool.query(`SELECT id FROM ${name} ORDER BY id`)).rows.map((r: { id: number }) => r.id);
}

/** Asserts that `p` rejects with an adapter error whose message matches `re`, and returns it. */
export async function adapterError(p: Promise<unknown>, re: RegExp): Promise<Error> {
  try {
    await p;
  } catch (e) {
    assert.ok(e instanceof Error, String(e));
    assert.match(e.message, /^lexlegis\/pg: /);
    assert.match(e.message, re);
    assert.ok(!e.message.includes(password), e.message);
    return e;
  }
  assert.fail(`resolved, want an error that matches ${re}`);
}

/** Copies `test/fixtures/db/<dir>` for `runner`, and links `pg` of the repository into it. */
export function dbProject(dir: string, runner: Runner): Project {
  const project = copyFixture(join('db', dir), runner);
  symlinkSync(join(import.meta.dirname, '..', '..', 'node_modules', 'pg'), join(project.dir, 'node_modules', 'pg'));
  return project;
}

/** Waits up to 2 seconds until no server process has the application name `name`, and returns how many remain. */
export async function backends(name: string): Promise<number> {
  for (let i = 0; ; i++) {
    const [{ n }] = await sql('SELECT count(*)::int AS n FROM pg_stat_activity WHERE application_name = $1', [name]);
    if (n === 0 || i === 20) return n;
    await new Promise((r) => setTimeout(r, 100));
  }
}

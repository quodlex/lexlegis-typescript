/**
 * The adapter for `pg` and PostgreSQL (ADR 0006), entry point `@quodlex/lexlegis/pg`.
 * It imports no package: the developer passes a new `pg.Client`, and the adapter uses only the functions of PgClient.
 */

import { control } from './pgcontrol.ts';

/** The fields of a `pg` query config that the adapter passes on unchanged. */
export interface QueryConfig {
  text: string;
  values?: unknown[];
  name?: string;
  rowMode?: 'array';
  types?: unknown;
}

/** The fields of a `pg` query result. A text with several statements resolves with an array of them. */
export interface QueryResult {
  command: string;
  rowCount: number | null;
  rows: any[];
  fields: any[];
}

/** The part of a `pg.Client` that the adapter uses. */
export interface PgClient {
  connect(): Promise<unknown>;
  query(textOrConfig: string | QueryConfig, values?: unknown[]): Promise<any>;
  end(): Promise<unknown>;
  on(event: 'error' | 'end', listener: (...args: any[]) => void): unknown;
}

/** The part of a `pg.Pool` that the handle has. */
export interface PgPool {
  query(textOrConfig: string | QueryConfig, values?: unknown[]): Promise<QueryResult>;
  connect(): Promise<PgLease>;
  end(): Promise<void>;
  on(event: string, listener: (...args: any[]) => void): this;
}

/** The part of a `pg.PoolClient` that a lease has. */
export interface PgLease {
  query(textOrConfig: string | QueryConfig, values?: unknown[]): Promise<QueryResult>;
  release(err?: Error | boolean): void;
}

const WAIT_MS = 10_000;
const LOST = 'the outer transaction ended or the connection was lost, so rows can remain in the database';

function fail(text: string, cause?: unknown): Error {
  return new Error(`lexlegis/pg: ${text}`, cause === undefined ? undefined : { cause });
}

function textOf(q: unknown): unknown {
  return typeof q === 'string' ? q : (q as { text?: unknown } | null)?.text;
}

/** Throws at once for the forms that the handle does not support, so a callback caller sees the error. */
function refuse(op: string, q: unknown, values: unknown, rest: unknown[]): void {
  if (typeof values === 'function' || rest.some((a) => typeof a === 'function')) {
    throw fail(`${op} with a callback is not supported: use the promise form`);
  }
  // pg treats a config with a callback as the callback form, and query then returns no promise.
  if (typeof (q as { callback?: unknown } | null)?.callback === 'function') {
    throw fail(`${op} with a callback is not supported: use the promise form`);
  }
  if (typeof q === 'object' && q !== null && typeof (q as { submit?: unknown }).submit === 'function') {
    throw fail(`${op} with a Submittable, such as pg-cursor or pg-query-stream, is not supported`);
  }
}

function noop(command: string): QueryResult {
  return { command, rowCount: null, rows: [], fields: [] };
}

async function endQuietly(client: PgClient): Promise<void> {
  try {
    await client.end();
  } catch {
    // The client is broken already; begin reports the first error.
  }
}

interface Waiter {
  resolve(): void;
  reject(err: Error): void;
  /** The waiter wants a lease. */
  lease: boolean;
  /** Runs only while a lease holds the connection: a wait behind other pool.query calls has no limit. */
  timer?: ReturnType<typeof setTimeout>;
}

/** The outer transaction of one run. `pool` is the handle for the application. */
export class Tx {
  readonly pool: PgPool;
  readonly #client: PgClient;
  #tail: Promise<unknown> = Promise.resolve();
  #held = false;
  #leaseHolds = false;
  readonly #waiters: Waiter[] = [];
  #counter = 0;
  /** The savepoint of the open application transaction. */
  #app: string | undefined;
  /** Why later calls reject: rollback() or pool.end(). */
  #stopped: string | undefined;
  /** The first sign of an escape. */
  #escape: Error | undefined;
  #done = false;
  #ended = false;

  private constructor(client: PgClient) {
    this.#client = client;
    // pg can emit error more than once, then end. Without a listener an error event ends the process.
    client.on('error', (err: unknown) => this.#lose(fail('the client emitted an error event', err)));
    client.on('end', () => this.#lose(fail('the client emitted an end event')));
    const pool: PgPool = {
      query: (q, values, ...rest: unknown[]) => {
        refuse('pool.query', q, values, rest);
        return this.#poolQuery(q, values);
      },
      connect: (...args: unknown[]) => {
        if (args.some((a) => typeof a === 'function')) throw fail('pool.connect with a callback is not supported: use the promise form');
        return this.#acquire(true).then(() => this.#lease());
      },
      end: async () => {
        this.#stop('pool.end() was called, so the handle runs no more statements');
      },
      on() {
        return this;
      },
    };
    this.pool = pool;
  }

  /** Returns to the first savepoint, rolls back and ends the client. A second call does nothing. */
  async rollback(): Promise<void> {
    if (this.#done) return;
    this.#done = true;
    this.#stop('rollback() was called, so the handle runs no more statements');
    await this.#tail;
    try {
      if (this.#escape) throw fail(`rollback: ${LOST}`, this.#escape);
      try {
        await this.#send('ROLLBACK TO SAVEPOINT lexlegis_0');
      } catch (e) {
        throw fail(`rollback: ${LOST}`, e);
      }
      try {
        await this.#send('ROLLBACK');
      } catch (e) {
        throw fail('rollback: the final ROLLBACK failed', e);
      }
    } finally {
      this.#ended = true;
      await endQuietly(this.#client);
    }
  }

  /** @internal Connects and starts the outer transaction; see begin. */
  static async open(client: PgClient): Promise<Tx> {
    const tx = new Tx(client);
    try {
      await client.connect();
    } catch (e) {
      await endQuietly(client);
      throw fail('begin: the client could not connect. begin needs a new pg.Client that is not connected', e);
    }
    try {
      await client.query('BEGIN');
      await client.query('SAVEPOINT lexlegis_0');
    } catch (e) {
      await endQuietly(client);
      throw fail('begin: the outer transaction could not start', e);
    }
    return tx;
  }

  #lose(err: Error): void {
    if (!this.#escape && !this.#ended) this.#escape = err;
  }

  #check(): void {
    if (this.#escape) throw fail(`${LOST}. The adapter runs no more statements in this run`, this.#escape);
    if (this.#stopped) throw fail(this.#stopped);
  }

  #stop(text: string): void {
    this.#stopped ??= text;
    for (const w of this.#waiters.splice(0)) {
      clearTimeout(w.timer);
      w.reject(fail(`${text}. A call that waited for the connection did not run`));
    }
  }

  #acquire(lease = false): Promise<void> {
    try {
      this.#check();
    } catch (e) {
      return Promise.reject(e);
    }
    if (!this.#held) {
      this.#held = true;
      this.#hold(lease);
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      const w: Waiter = { resolve, reject, lease };
      this.#waiters.push(w);
      if (this.#leaseHolds) this.#arm(w);
    });
  }

  #arm(w: Waiter): void {
    w.timer ??= setTimeout(() => {
      this.#waiters.splice(this.#waiters.indexOf(w), 1);
      w.reject(fail('a call waited 10 seconds for the connection: a lease or an application transaction holds it. Release the lease, and do not call pool.query inside an application transaction'));
    }, WAIT_MS);
  }

  /** Records who holds the connection, and starts or stops the wait limit of each waiter. */
  #hold(lease: boolean): void {
    this.#leaseHolds = lease;
    for (const w of this.#waiters) {
      if (lease) this.#arm(w);
      else {
        clearTimeout(w.timer);
        w.timer = undefined;
      }
    }
  }

  #free(): void {
    const w = this.#waiters.shift();
    if (w) {
      clearTimeout(w.timer);
      this.#hold(w.lease);
      w.resolve();
    } else {
      this.#held = false;
      this.#leaseHolds = false;
    }
  }

  /** Runs `fn` after every earlier statement, one at a time. */
  #serial<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.#tail.then(() => {
      this.#check();
      return fn();
    });
    this.#tail = run.catch(() => undefined);
    return run;
  }

  async #send(q: string | QueryConfig, values?: unknown[]): Promise<any> {
    try {
      return values === undefined ? await this.#client.query(q) : await this.#client.query(q, values);
    } catch (e) {
      // pg gives up on the statement but does not cancel it on the server, so the connection cannot be trusted.
      if (e instanceof Error && e.message === 'Query read timeout') this.#lose(fail('a statement passed the client query_timeout', e));
      throw e;
    }
  }

  /** An internal statement whose failure is an escape. */
  async #must(sql: string, cause?: unknown): Promise<any> {
    try {
      return await this.#send(sql);
    } catch (e) {
      this.#lose(fail(`${sql} failed`, e));
      throw fail(`${sql} failed: ${LOST}`, cause ?? e);
    }
  }

  /** Runs an application statement, inside a guard when `guard` is true. */
  async #run(q: string | QueryConfig, values: unknown[] | undefined, guard: boolean): Promise<QueryResult> {
    const name = guard ? `lexlegis_${++this.#counter}` : undefined;
    if (name) await this.#must(`SAVEPOINT ${name}`);
    let result: QueryResult;
    try {
      result = await this.#send(q, values);
    } catch (e) {
      if (this.#escape) throw fail(LOST, e);
      if (name) {
        await this.#must(`ROLLBACK TO SAVEPOINT ${name}`, e);
        await this.#must(`RELEASE SAVEPOINT ${name}`, e);
      }
      throw e;
    }
    if (name) await this.#must(`RELEASE SAVEPOINT ${name}`);
    return result;
  }

  /** Returns to the savepoint of an application transaction and releases it. */
  async #undo(name: string): Promise<QueryResult> {
    const result = await this.#must(`ROLLBACK TO SAVEPOINT ${name}`);
    await this.#must(`RELEASE SAVEPOINT ${name}`);
    return result;
  }

  async #poolQuery(q: string | QueryConfig, values: unknown[] | undefined): Promise<QueryResult> {
    this.#check();
    const kind = control(textOf(q));
    if (kind === 'unsupported') throw unsupported('pool.query');
    if (kind) throw fail('pool.query: a control statement or a savepoint statement needs a lease. Use a lease for a transaction: const c = await pool.connect()');
    await this.#acquire();
    try {
      return await this.#serial(() => this.#run(q, values, this.#app === undefined));
    } finally {
      this.#free();
    }
  }

  #lease(): PgLease {
    let released = false;
    return {
      query: (q, values, ...rest: unknown[]) => {
        refuse('lease.query', q, values, rest);
        if (released) return Promise.reject(fail('lease.query: the lease was released'));
        return this.#serial(() => this.#leaseStatement(q, values));
      },
      release: (err) => {
        if (released) throw fail('release: the lease was released already');
        released = true;
        if (err) {
          // Read the transaction in turn, after the statements that the lease sent before the release, as pg runs them.
          // A failure is an escape, which the next call and rollback report.
          this.#serial(async () => {
            const name = this.#app;
            if (!name) return undefined;
            this.#app = undefined;
            return this.#undo(name);
          }).catch(() => undefined);
        }
        this.#free();
      },
    };
  }

  async #leaseStatement(q: string | QueryConfig, values: unknown[] | undefined): Promise<QueryResult> {
    const kind = control(textOf(q));
    const name = this.#app;
    switch (kind) {
      case 'unsupported':
        throw unsupported('lease.query');
      case 'begin': {
        if (name) return noop('BEGIN');
        const next = `lexlegis_${++this.#counter}`;
        const result = await this.#must(`SAVEPOINT ${next}`);
        this.#app = next;
        return { ...result, command: 'BEGIN' };
      }
      case 'commit':
        if (!name) return noop('COMMIT');
        this.#app = undefined;
        try {
          return { ...(await this.#send(`RELEASE SAVEPOINT ${name}`)), command: 'COMMIT' };
        } catch (e) {
          if (this.#escape) throw fail(LOST, e);
          // A failed statement stopped the application transaction: PostgreSQL rolls it back on COMMIT.
          return this.#undo(name);
        }
      case 'rollback':
        if (!name) return noop('ROLLBACK');
        this.#app = undefined;
        return this.#undo(name);
      case 'savepoint':
        if (!name) throw fail('lease.query: a savepoint statement outside an application transaction is not supported. Send BEGIN first');
        return this.#run(q, values, false);
      default:
        return this.#run(q, values, name === undefined);
    }
  }
}

function unsupported(op: string): Error {
  return fail(`${op}: isolation levels, READ ONLY, DEFERRABLE, COMMIT AND CHAIN and a control statement in a text with other statements are not supported. Send BEGIN, COMMIT or ROLLBACK alone`);
}

/** Connects the new client and starts the outer transaction. Pass `tx.pool` to the application. */
export function begin(client: PgClient): Promise<Tx> {
  const c = client as unknown as Record<string, unknown> | null;
  if (typeof c !== 'object' || c === null || !['connect', 'query', 'end', 'on'].every((k) => typeof c[k] === 'function')) {
    return Promise.reject(fail('begin needs a new pg.Client: the value has no connect, query, end or on function'));
  }
  // A pg.Pool has the same functions, but it sends each statement to any connection, outside the outer transaction.
  if (typeof c.totalCount === 'number') {
    return Promise.reject(fail('begin needs a new pg.Client, not a pg.Pool. Pass new pg.Client(...), and give tx.pool to the application'));
  }
  return Tx.open(client);
}

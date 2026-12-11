// DB-1: laws that write through the handle, with a lease and an application transaction.
// Each run inserts id 0 in given, so a row left by an earlier run gives a duplicate key.
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { action, Law, type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { begin, type Tx } from '@quodlex/lexlegis/pg';
import pg from 'pg';

abstract class StockLaw extends Law {
  abstract table: string;
  tx?: Tx;
  count = 0;
  override async beforeRun() {
    this.tx = await begin(new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000 }));
  }
  override async afterRun() {
    await this.tx?.rollback();
  }
  async given() {
    // Each run notes the rows it finds at its start in OUT/rows-<table>, which must be 0 (DB-1).
    const { rows } = await this.tx!.pool.query(`SELECT count(*)::int AS n FROM ${this.table}`);
    appendFileSync(join(process.env.OUT as string, `rows-${this.table}`), `${rows[0].n}\n`);
    await this.tx!.pool.query(`INSERT INTO ${this.table} (id, v) VALUES (0, 'given')`);
    this.count = 1;
  }
  actions() {
    return [
      action('add', {}, async () => {
        await this.tx!.pool.query(`INSERT INTO ${this.table} (id) SELECT max(id) + 1 FROM ${this.table}`);
        this.count++;
      }),
      action('add_in_transaction', {}, async () => {
        const c = await this.tx!.pool.connect();
        try {
          await c.query('BEGIN');
          await c.query({ text: `INSERT INTO ${this.table} (id) SELECT max(id) + 1 FROM ${this.table}` });
          await c.query('COMMIT');
        } finally {
          c.release();
        }
        this.count++;
      }),
    ];
  }
  async check(c: C) {
    const { rows } = await this.tx!.pool.query(`SELECT count(*)::int AS n FROM ${this.table}`);
    c.verify(rows[0].n === this.count, `count is ${rows[0].n}, want ${this.count}`);
  }
  override runs() {
    return 20;
  }
  override maxActions() {
    return 5;
  }
}

class StockPassLaw extends StockLaw {
  table = 'stock_pass';
}

class StockFailLaw extends StockLaw {
  table = 'stock_fail';
  override async check(c: C) {
    await super.check(c);
    c.verify(this.count < 3, `count is ${this.count}`);
  }
}

class StockThrowLaw extends StockLaw {
  table = 'stock_throw';
  override async check(c: C) {
    await super.check(c);
    if (this.count >= 2) throw new Error('check threw');
  }
}

lawTest(() => new StockPassLaw());
lawTest(() => new StockFailLaw());
lawTest(() => new StockThrowLaw());

// DB-5: the server ends the connection of the run. The adapter listens to error and end, so the process goes on,
// and rollback in afterRun rejects.
import { action, Law, type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { begin, type Tx } from '@quodlex/lexlegis/pg';
import pg from 'pg';

const url = process.env.DATABASE_URL;

class TerminatedLaw extends Law {
  tx?: Tx;
  override async beforeRun() {
    this.tx = await begin(new pg.Client({ connectionString: url, connectionTimeoutMillis: 5000 }));
  }
  override async afterRun() {
    await this.tx?.rollback();
  }
  async given() {
    const { rows } = await this.tx!.pool.query('SELECT pg_backend_pid() AS pid');
    const admin = new pg.Client({ connectionString: url });
    await admin.connect();
    await admin.query('SELECT pg_terminate_backend($1)', [rows[0].pid]);
    await admin.end();
    // Give the client time to see the end of the connection and emit its events.
    await new Promise((r) => setTimeout(r, 200));
  }
  actions() {
    return [action('select', {}, () => this.tx!.pool.query('SELECT 1'))];
  }
  check(c: C) {
    c.verify(true, 'ok');
  }
  override runs() {
    return 1;
  }
}

lawTest(() => new TerminatedLaw());

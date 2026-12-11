// DB-2: begin rejects in beforeRun, so the law has a hook failure. The host name does not exist.
import { action, Law, type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { begin, type Tx } from '@quodlex/lexlegis/pg';
import pg from 'pg';

class UnreachableLaw extends Law {
  tx?: Tx;
  override async beforeRun() {
    this.tx = await begin(new pg.Client({ connectionString: process.env.BAD_URL, connectionTimeoutMillis: 2000 }));
  }
  override async afterRun() {
    await this.tx?.rollback();
  }
  given() {}
  actions() {
    return [action('noop', {}, () => {})];
  }
  check(c: C) {
    c.verify(true, 'ok');
  }
}

lawTest(() => new UnreachableLaw());

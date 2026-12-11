// A hand-written reset with node:sqlite (HK-1): BEGIN in beforeRun, ROLLBACK in afterRun. Not the pg adapter.
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { action, Law, type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';

const out = process.env.OUT as string;
const note = (file: string, line: string) => appendFileSync(join(out, file), `${line}\n`);

class RollbackLaw extends Law {
  db: DatabaseSync | undefined;

  override beforeRun() {
    this.db = new DatabaseSync(join(out, 'app.db'));
    this.db.exec('CREATE TABLE IF NOT EXISTS items (id INTEGER PRIMARY KEY)');
    this.db.exec('BEGIN');
  }

  override afterRun() {
    if (this.db === undefined) return;
    try {
      this.db.exec('ROLLBACK');
    } finally {
      this.db.close();
    }
  }

  private count(): number {
    return Number((this.db?.prepare('SELECT count(*) AS n FROM items').get() as { n: number }).n);
  }

  // Each run notes the rows that it sees at its start, and the rows after its last check.
  given() {
    note('seen', String(this.count()));
  }

  actions() {
    return [action('insert', {}, () => void this.db?.exec('INSERT INTO items DEFAULT VALUES'))];
  }

  check(c: C) {
    note('rows', String(this.count()));
    c.verify(this.count() >= 0, 'the row count is not negative');
  }

  override runs() {
    return 10;
  }
}

lawTest(() => new RollbackLaw());

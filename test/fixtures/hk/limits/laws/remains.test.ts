// What a rollback does not undo (HK-7): an action sets a module variable, writes a file and commits a row through a
// second connection, then writes a row through the connection that the hooks roll back. One action per run, so the
// second connection commits before the reset connection holds a write lock (plan 04, unit 04.0 result 5).
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { action, Law, type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';

const out = process.env.OUT as string;
const file = join(out, 'app.db');
const written = join(out, 'written.txt');
let changes = 0;

/** A short connection that reads the committed rows of a table. */
const committed = (table: string) => {
  const db = new DatabaseSync(file);
  try {
    return Number((db.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n);
  } finally {
    db.close();
  }
};

class RemainsLaw extends Law {
  db: DatabaseSync | undefined;

  override beforeRun() {
    this.db = new DatabaseSync(file);
    this.db.exec('CREATE TABLE IF NOT EXISTS items (id INTEGER PRIMARY KEY); CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY)');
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

  // Each run notes what it finds at its start: the module variable, the lines of the file, the committed rows of the
  // second connection and the rows of the reset connection.
  given() {
    const lines = existsSync(written) ? readFileSync(written, 'utf8').split('\n').filter(Boolean).length : 0;
    appendFileSync(join(out, 'start'), `${changes} ${lines} ${committed('audit')} ${committed('items')}\n`);
  }

  actions() {
    return [
      action('change', {}, () => {
        changes++;
        appendFileSync(written, 'x\n');
        const other = new DatabaseSync(file);
        try {
          other.exec('INSERT INTO audit DEFAULT VALUES');
        } finally {
          other.close();
        }
        this.db?.exec('INSERT INTO items DEFAULT VALUES');
      }),
    ];
  }

  check(c: C) {
    c.verify(changes >= 0, 'changes is not negative');
  }

  override maxActions() {
    return 1;
  }

  override runs() {
    return 10;
  }
}

lawTest(() => new RemainsLaw());

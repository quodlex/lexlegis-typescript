// DB-8: the wallet law with its balance in a table. Each run rolls back through the pg adapter. WALLET_BUG=1 turns on
// the overdraft bug. The test creates the table wallets (id int primary key, balance int).
import { action, Gen, Law, type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { begin, type PgPool, type Tx } from '@quodlex/lexlegis/pg';
import pg from 'pg';

class InvalidAmount extends Error {}

const buggy = process.env.WALLET_BUG === '1';

class Wallet {
  db: PgPool;
  constructor(db: PgPool) {
    this.db = db;
  }
  async balance(): Promise<number> {
    const { rows } = await this.db.query('SELECT balance FROM wallets WHERE id = 1');
    return (rows[0] as { balance: number }).balance;
  }
  async deposit(n: number) {
    if (n <= 0) throw new InvalidAmount();
    await this.db.query('UPDATE wallets SET balance = balance + $1 WHERE id = 1', [n]);
  }
  async withdraw(n: number) {
    if (n <= 0) throw new InvalidAmount();
    if (n > (await this.balance()) + (buggy ? 1 : 0)) throw new InvalidAmount();
    await this.db.query('UPDATE wallets SET balance = balance - $1 WHERE id = 1', [n]);
  }
}

class BalanceNeverNegativeLaw extends Law {
  tx?: Tx;
  wallet!: Wallet;
  balance = 0;

  override async beforeRun() {
    this.tx = await begin(new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000 }));
  }
  override async afterRun() {
    await this.tx?.rollback();
  }
  async given() {
    this.wallet = new Wallet(this.tx!.pool);
    await this.tx!.pool.query('INSERT INTO wallets VALUES (1, 100)');
  }
  actions() {
    const amount = { amount: Gen.int(-10, 200) };
    return [
      action('deposit', amount, ({ amount }) => this.wallet.deposit(amount)),
      action('withdraw', amount, async ({ amount }) => {
        await this.wallet.withdraw(amount);
        this.balance = await this.wallet.balance();
      }),
    ];
  }
  check(c: C) {
    c.verify(this.balance >= 0, `balance is ${this.balance}`);
  }
  override rejections() {
    return [InvalidAmount];
  }
}

lawTest(() => new BalanceNeverNegativeLaw());

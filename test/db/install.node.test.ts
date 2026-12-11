// DB-8: the adapter is optional: its package and import parts, and the wallet law in a table under the command.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { walletInTable } from './install.cases.ts';

const root = join(import.meta.dirname, '..', '..');
const imports = (file: string) =>
  [...readFileSync(file, 'utf8').matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)['"]([^'"]+)['"]/g)].map((m) => m[1]);

test('DB-8: package.json has no dependency, pg is no peer, and exports has ./pg', () => {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  assert.ok(pkg.dependencies === undefined || Object.keys(pkg.dependencies).length === 0);
  assert.ok(!('pg' in (pkg.peerDependencies ?? {})));
  assert.deepEqual(pkg.exports['./pg'], { types: './dist/pg.d.ts', default: './dist/pg.js' });
  assert.ok(existsSync(join(root, 'dist', 'pg.js')));
  assert.ok(existsSync(join(root, 'dist', 'pg.d.ts')));
});

// The adapter: its entry point and its internal control statement rule.
const ADAPTER = ['pg.ts', 'pgcontrol.ts'];

test('DB-8: the adapter imports no module of the core, no runner and no package', () => {
  for (const file of ADAPTER) {
    for (const spec of imports(join(root, 'src', file))) assert.ok(spec.startsWith('node:') || spec === './pgcontrol.ts', `${file} imports ${spec}`);
  }
});

test('DB-8: the core and both runner entry points import neither the adapter nor pg', () => {
  const files = [
    ...readdirSync(join(root, 'src')).filter((f) => f.endsWith('.ts') && !ADAPTER.includes(f)).map((f) => join(root, 'src', f)),
    join(root, 'src', 'runners', 'node.ts'),
    join(root, 'src', 'runners', 'vitest.ts'),
  ];
  for (const file of files) {
    for (const spec of imports(file)) assert.ok(!/^pg($|\/)|(^|\/)pg\.(ts|js)$/.test(spec), `${file} imports ${spec}`);
  }
});

walletInTable('node');

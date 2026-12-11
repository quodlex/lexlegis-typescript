import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { findLawFiles } from '../src/cli/discover.ts';

test('findLawFiles: law files under laws/, in name order, without node_modules', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'discover-'));
  try {
    const laws = join(cwd, 'laws');
    for (const d of ['sub', 'node_modules/dep', 'sub/node_modules']) mkdirSync(join(laws, d), { recursive: true });
    for (const f of ['b.test.ts', 'a.test.mjs', 'sub/c.test.js', 'x.test.cts', 'base.ts', 'node_modules/dep/d.test.js', 'sub/node_modules/e.test.ts']) {
      writeFileSync(join(laws, f), '');
    }
    assert.deepEqual(findLawFiles(cwd), ['a.test.mjs', 'b.test.ts', 'sub/c.test.js'].map((f) => join(laws, f)));
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test('findLawFiles: a broken link to a law file names the file', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'discover-'));
  try {
    mkdirSync(join(cwd, 'laws'));
    symlinkSync(join(cwd, 'gone.ts'), join(cwd, 'laws', 'old.test.ts'));
    assert.throws(() => findLawFiles(cwd), /^Error: cannot read the law file laws\/old\.test\.ts: ENOENT/);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test('findLawFiles: follows a linked folder under laws/, once, and a link loop ends', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'discover-'));
  try {
    mkdirSync(join(cwd, 'laws'));
    mkdirSync(join(cwd, 'shared'));
    writeFileSync(join(cwd, 'shared', 'wallet.test.ts'), '');
    symlinkSync(join(cwd, 'shared'), join(cwd, 'laws', 'shared'));
    symlinkSync(join(cwd, 'laws'), join(cwd, 'shared', 'back'));
    // A broken link that is not a law file is not read.
    symlinkSync(join(cwd, 'gone'), join(cwd, 'laws', 'gone'));
    assert.deepEqual(findLawFiles(cwd), [join(cwd, 'laws', 'shared', 'wallet.test.ts')]);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

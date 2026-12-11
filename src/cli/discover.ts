import type { Dirent } from 'node:fs';
import { readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { RunnerName } from './args.ts';

/** The endings of a law file (ADR 0004 amendment 2). `.test.cts` is not one. */
export const LAW_FILE = /\.test\.(ts|mts|js|mjs|cjs)$/;

/** The entries of a folder. Undefined if the folder is `laws/` itself and it is missing. */
function readEntries(dir: string, isRoot: boolean): Dirent[] | undefined {
  try {
    return readdirSync(dir, { withFileTypes: true });
  } catch (e) {
    const code = (e as { code?: unknown }).code;
    if (isRoot && (code === 'ENOENT' || code === 'ENOTDIR')) return undefined;
    throw e;
  }
}

/** What a folder entry is, after a link. Undefined for a broken link that is not a law file. */
function kindOf(d: Dirent, path: string, isLaw: boolean, cwd: string): { isFile(): boolean; isDirectory(): boolean } | undefined {
  if (!d.isSymbolicLink()) return d;
  try {
    return statSync(path);
  } catch (e) {
    // A broken link: name the law file rather than fail with a stack.
    if (isLaw) throw new Error(`cannot read the law file ${relative(cwd, path)}: ${(e as Error).message}`, { cause: e });
    return undefined;
  }
}

/**
 * The absolute paths of the law files under `<cwd>/laws`, outside `node_modules`, in name order. A missing `laws/` gives
 * none. A linked folder is followed once (ADR 0004 amendment 7). Throws with the file name if a law file cannot be read,
 * such as a broken link.
 */
export function findLawFiles(cwd: string): string[] {
  const laws = join(cwd, 'laws');
  const found: string[] = [];
  const seen = new Set<string>();
  const walk = (dir: string): void => {
    const entries = readEntries(dir, dir === laws);
    if (!entries) return;
    // A link loop, or a folder linked twice, is read once.
    const real = realpathSync(dir);
    if (seen.has(real)) return;
    seen.add(real);
    for (const d of entries) {
      // Packages under laws/ hold their own tests, which are not laws.
      if (d.name === 'node_modules') continue;
      const path = join(dir, d.name);
      const isLaw = LAW_FILE.test(d.name);
      const kind = kindOf(d, path, isLaw, cwd);
      if (kind?.isDirectory()) walk(path);
      else if (isLaw && kind?.isFile()) found.push(path);
    }
  };
  walk(laws);
  return found.sort();
}

/**
 * The runner of ADR 0004: the given one, else `vitest` if `package.json` in `cwd` lists `vitest` in
 * `dependencies` or `devDependencies`, else `node`. Throws if `package.json` is not valid JSON.
 */
export function chooseRunner(cwd: string, given: RunnerName | undefined): RunnerName {
  if (given) return given;
  let text: string;
  try {
    text = readFileSync(join(cwd, 'package.json'), 'utf8');
  } catch (e) {
    if ((e as { code?: unknown }).code === 'ENOENT') return 'node';
    throw new Error(`cannot read package.json to choose the runner: ${(e as Error).message}`, { cause: e });
  }
  let pkg: unknown;
  try {
    pkg = JSON.parse(text);
  } catch (e) {
    throw new Error(`package.json is not valid JSON, so the runner cannot be chosen: ${(e as Error).message}. Fix it, or give --runner`, { cause: e });
  }
  const lists = (key: string) => {
    const v = (pkg as Record<string, unknown> | null)?.[key];
    return typeof v === 'object' && v !== null && Object.hasOwn(v, 'vitest');
  };
  return lists('dependencies') || lists('devDependencies') ? 'vitest' : 'node';
}

/** The test filter option in `NODE_OPTIONS`, if any (ADR 0004 amendment). The children of the runner would obey it. */
export function testFilter(nodeOptions: string | undefined): string | undefined {
  // Node.js accepts `_` in place of `-` in an option name, and a quoted option.
  return /(?:^|\s)"?(--test[-_](?:name[-_]pattern|skip[-_]pattern|only|shard))(?=[=\s"]|$)/.exec(nodeOptions ?? '')?.[1]?.replaceAll('_', '-');
}

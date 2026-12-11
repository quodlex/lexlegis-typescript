import { randomUUID } from 'node:crypto';
import { accessSync, constants, linkSync, lstatSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import type { LawRecord } from '../record.ts';

// The JSON report of RP-7 and the path rules of RP-8.

// Node.js 22 and later have both. TypeScript has no type for them yet.
const { rawJSON } = JSON as unknown as { rawJSON(text: string): unknown };
/** JSON text with each number kept as its source digits, so no digit changes on the way (RP-6, RP-7). */
const exact = (text: string): unknown =>
  JSON.parse(text, (_k: string, v: unknown, ctx?: { source?: string }) => (typeof v === 'number' && ctx?.source ? rawJSON(ctx.source) : v));

/** The JSON report in the shape of the specification. `laws` are passed or failed records, in name order. */
export function jsonReport(laws: LawRecord[]): string {
  const out = {
    spec: '0.1',
    laws: laws.map((r) => ({
      name: r.law,
      status: r.state,
      ...(r.state === 'failed' ? { reason: r.reason, message: r.message } : {}),
      seed: rawJSON(r.seed ?? '0'),
      runs: r.runs,
      ...(r.state === 'failed'
        ? {
            steps: (r.steps ?? []).map((s) => ({
              action: s.action,
              input: Object.fromEntries(Object.entries(s.input).map(([k, v]) => [k, exact(v)])),
              rejected: s.rejected,
            })),
          }
        : {}),
    })),
  };
  return `${JSON.stringify(out, null, 2)}\n`;
}

const isReport = (text: string) => {
  try {
    const v: unknown = JSON.parse(text);
    return typeof v === 'object' && v !== null && !Array.isArray(v) && Object.keys(v).sort().join() === 'laws,spec';
  } catch {
    return false;
  }
};

/**
 * Prepares the `--json` path before any law runs (RP-8): removes a lexlegis report there and checks that the
 * directory is writable. Returns why the command must stop, or undefined. Any other file stays.
 */
export function clearJsonPath(path: string): string | undefined {
  const dir = dirname(path);
  try {
    if (!statSync(dir).isDirectory()) return `the directory of --json=${path} is not a directory`;
    accessSync(dir, constants.W_OK);
  } catch (e) {
    return `the directory of --json=${path} is missing or not writable: ${(e as Error).message}`;
  }
  let file;
  try {
    file = lstatSync(path);
  } catch (e) {
    if ((e as { code?: unknown }).code === 'ENOENT') return undefined;
    return `cannot check --json=${path}: ${(e as Error).message}`;
  }
  const keep = `--json=${path} holds something that is not a lexlegis report, so the command keeps it and runs no law`;
  if (!file.isFile()) return keep;
  try {
    if (!isReport(readFileSync(path, 'utf8'))) return keep;
    unlinkSync(path);
  } catch (e) {
    return `cannot remove the old report at --json=${path}: ${(e as Error).message}`;
  }
  return undefined;
}

/**
 * Writes the report with mode 0600 to a temporary file and links it at the path, so no partial file remains and a
 * file that appeared at the path while the laws ran stays (RP-8, ADR 0004 amendment 8). Returns an error message or undefined.
 */
export function writeJson(path: string, text: string): string | undefined {
  const tmp = join(dirname(path), `.${basename(path)}.${randomUUID()}.tmp`);
  try {
    writeFileSync(tmp, text, { mode: 0o600, flag: 'wx' });
    linkSync(tmp, path);
    return undefined;
  } catch (e) {
    if ((e as { code?: unknown }).code === 'EEXIST') return `--json=${path} appeared while the laws ran, so the command keeps it and writes no report`;
    return `cannot write --json=${path}: ${(e as Error).message}`;
  } finally {
    try {
      unlinkSync(tmp);
    } catch {
      // The temporary file was not created.
    }
  }
}

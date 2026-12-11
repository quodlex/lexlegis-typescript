const UNSHOWN = '(value cannot be shown)';
/** The text of HK-6 for a value that a hook threw and that cannot become text. */
export const NO_TEXT = 'the value could not be converted to text';

/**
 * `<class>: <message>` for an `Error`, `<typeof>: <text>` for any other value (EX-7), and `<typeof>: <unshown>`
 * when that text cannot be made. Never throws.
 */
export function describeThrown(v: unknown, unshown = UNSHOWN): string {
  try {
    if (v instanceof Error) return `${v.constructor.name || 'Error'}: ${v.message}`;
    return `${typeof v}: ${String(v)}`;
  } catch {
    return `${typeof v}: ${unshown}`;
  }
}

/** Any thrown object whose `name` is `AssertionError` (ADR 0003 amendment). */
export function isAssertionError(v: unknown): boolean {
  try {
    return typeof v === 'object' && v !== null && (v as { name?: unknown }).name === 'AssertionError';
  } catch {
    return false;
  }
}

/** `v instanceof C`, or false if the check throws, as it does for a revoked Proxy. Never throws. */
export function isInstance<T>(v: unknown, C: abstract new (...args: any[]) => T): v is T {
  try {
    return v instanceof C;
  } catch {
    return false;
  }
}

/** The message of a failed verification that a check threw, or `check failed` if it has none. */
export function assertionMessage(v: unknown): string {
  try {
    const m = (v as { message?: unknown }).message;
    if (typeof m === 'object' && m !== null) return show(m);
    return String(m ?? '') || 'check failed';
  } catch {
    return UNSHOWN;
  }
}

/** A short text of a wrong value for a configuration error message. Never throws. */
export function show(v: unknown): string {
  try {
    if (typeof v === 'string') return JSON.stringify(v);
    if (typeof v === 'bigint') return `${v}n`;
    if (typeof v === 'function') return 'a function';
    if (v instanceof Promise) return 'a promise';
    if (Array.isArray(v)) return 'an array';
    if (typeof v === 'object' && v !== null) return `an object (${v.constructor?.name || 'no class'})`;
    return String(v);
  } catch {
    return typeof v;
  }
}

/**
 * One `caused by:` line for each value in the `cause` chain of `e`, at most 100, or '' if it has no cause.
 * The TAP reporter of node:test drops `cause`, so lawTest adds these lines to the message (ADR 0004 amendment 2).
 */
export function causeLines(e: unknown): string {
  const lines: string[] = [];
  let cur = e;
  for (let i = 0; i < 100; i++) {
    try {
      if (!(cur instanceof Error) || !('cause' in cur)) break;
      cur = cur.cause;
    } catch {
      break;
    }
    lines.push(`caused by: ${describeThrown(cur)}`);
  }
  return lines.join('\n');
}

/**
 * The error type of ADR 0002: the constructor name of the thrown value and of each value of its `cause` chain, or
 * `typeof` for a value that is not an `Error`, which ends the walk. At most 100 entries. A read that throws adds
 * `<unreadable>` and ends the walk (ADR 0002 amendment). Never throws.
 */
export function errorType(v: unknown): string[] {
  const names: string[] = [];
  let cur = v;
  for (let i = 0; i < 100; i++) {
    try {
      if (!(cur instanceof Error)) {
        names.push(typeof cur);
        break;
      }
      names.push(String(cur.constructor.name));
      if (!('cause' in cur)) break;
      cur = cur.cause;
    } catch {
      names.push('<unreadable>');
      break;
    }
  }
  return names;
}

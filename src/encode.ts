const MAX_DEPTH = 10;
// The default of util.inspect maxArrayLength, for array entries and object keys. With MAX_VALUES, no value, even a
// sparse array or one that shares a part many times, can make the report huge or hang the run (ADR 0004 amendment 6).
const MAX_ITEMS = 100;
const MAX_VALUES = 10_000;
const text = (s: string) => JSON.stringify(s);

/**
 * The JSON text of an input value by the mapping of RP-6. The library encodes each input before the call,
 * so an action that changes its argument does not change the report. Calls no `toJSON` or `toString` of the value.
 */
export function encode(value: unknown): string {
  return encodeAt(value, [], 1, { left: MAX_VALUES });
}

function encodeAt(v: unknown, outer: object[], depth: number, budget: { left: number }): string {
  if (budget.left-- <= 0) return text('[more]');
  try {
    const scalar = encodeScalar(v);
    if (scalar !== undefined) return scalar;
    const obj = v as object;
    if (outer.includes(obj)) return text('[cycle]');
    const proto: unknown = Object.getPrototypeOf(obj);
    const isArray = Array.isArray(obj);
    if (!isArray && proto !== Object.prototype && proto !== null) {
      const name: unknown = (proto as { constructor?: { name?: unknown } }).constructor?.name;
      return text(`[object ${typeof name === 'string' && name !== '' ? name : 'Object'}]`);
    }
    if (depth > MAX_DEPTH) return text('[deep]');
    const inner = [...outer, obj];
    const rec = obj as Record<string, unknown>;
    // A getter that throws makes only its own entry unreadable.
    const entry = (key: string | number) => {
      try {
        return encodeAt(rec[key], inner, depth + 1, budget);
      } catch {
        return text('[unreadable]');
      }
    };
    return isArray ? encodeArray((obj as unknown[]).length, entry) : encodeObject(Object.keys(obj), entry);
  } catch {
    return text('[unreadable]');
  }
}

/** The JSON text of a primitive, function or null, or undefined for an object or array. */
function encodeScalar(v: unknown): string | undefined {
  switch (typeof v) {
    case 'string':
      return text(v);
    case 'boolean':
      return v ? 'true' : 'false';
    case 'bigint':
      return BigInt.prototype.toString.call(v);
    case 'number':
      return Number.isFinite(v) ? JSON.stringify(v) : text(String(v)); // JSON.stringify(-0) is "0"
    case 'undefined':
      return text('undefined');
    case 'function':
      return text('[function]');
    case 'symbol':
      return text('[symbol]');
  }
  return v === null ? 'null' : undefined;
}

function encodeArray(length: number, entry: (i: number) => string): string {
  const items: string[] = [];
  for (let i = 0; i < Math.min(length, MAX_ITEMS); i++) items.push(entry(i));
  if (length > MAX_ITEMS) items.push(text(`[${length - MAX_ITEMS} more]`));
  return `[${items.join(',')}]`;
}

function encodeObject(keys: string[], entry: (k: string) => string): string {
  const fields = keys.slice(0, MAX_ITEMS).map((k) => `${text(k)}:${entry(k)}`);
  if (keys.length > MAX_ITEMS) {
    const more = text(`[${keys.length - MAX_ITEMS} more]`);
    fields.push(`${text('[more]')}:${more}`);
  }
  return `{${fields.join(',')}}`;
}

import type { Spec } from './gen.ts';
import type { Rng } from './prng.ts';
import type { Arg, Choose, Recorded } from './types.ts';

const ODD_CHARS = ['é', 'ß', '€', '😀', '\n', '\t', '\0', ' '];

/** The value that shrinking moves an int towards: zero, or the bound nearest to zero. */
export const target = (s: { min: number; max: number }) => Math.min(Math.max(0, s.min), s.max);

export function draw(rng: Rng, spec: Spec, list: readonly unknown[] | undefined): Arg {
  switch (spec.kind) {
    case 'int':
      return { spec, v: drawInt(rng, spec) };
    case 'bool':
      return { spec, v: rng.int(2) === 1 };
    case 'string':
      return { spec, v: drawString(rng) };
    case 'choice':
      if (list === undefined) throw new Error('lexlegis: internal error: a choice draw has no list');
      return { spec, v: rng.int(list.length) };
  }
}

function drawInt(rng: Rng, spec: { min: number; max: number }): number {
  if (rng.int(5) === 0) {
    const special = [...new Set([spec.min, spec.max, ...(spec.min <= 0 && spec.max >= 0 ? [0] : [])])];
    return special[rng.int(special.length)] as number;
  }
  return Math.min(spec.max, Number(BigInt(spec.min) + rng.below(BigInt(spec.max) - BigInt(spec.min) + 1n)));
}

function drawString(rng: Rng): string {
  if (rng.int(5) === 0) return '';
  let s = '';
  for (let n = 1 + rng.int(32); n > 0; n--) {
    // Printable ASCII, 32 to 126: no surrogates, so fromCodePoint gives the same string as fromCharCode.
    s += rng.int(10) === 0 ? ODD_CHARS[rng.int(ODD_CHARS.length)] : String.fromCodePoint(32 + rng.int(95));
  }
  return s;
}

export const randomChooser =
  (rng: Rng): Choose =>
  (avail, actions) => {
    const pick = rng.int(avail.length);
    const c = avail[pick];
    const args = actions[c.index].inputs.map(([, g], i) => draw(rng, g.spec, c.lists[i]));
    return { pick, args };
  };

/** Replays recorded steps. A step whose action is unavailable or whose choice is out of range is skipped. */
export function replayChooser(steps: Recorded[]): Choose {
  let next = 0;
  return (avail) => {
    while (next < steps.length) {
      const r = steps[next++];
      const pick = avail.findIndex((c) => c.index === r.a);
      if (pick < 0) continue;
      const lists = avail[pick].lists;
      if (r.args.some((a, i) => a.spec.kind === 'choice' && (a.v as number) >= (lists[i]?.length ?? 0))) continue;
      return { pick, args: r.args };
    }
    return null;
  };
}

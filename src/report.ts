import { escape } from './escape.ts';
import type { Report } from './types.ts';

// The failure text of RP-5. lawTest gives it to the runner (RP-1), and the command prints the same block.

export const runs = (n: number) => `${n} ${n === 1 ? 'run' : 'runs'}`;

/** The lines of text in a block: each line of a message gets the indent, so it cannot pass as a report line. */
const lines = (text: string) => escape(text, true).split('\n');

/** The replay line of a law (RP-5). It repeats `--runner` if the developer gave it to the command. */
export const replayLine = (name: string, seed: bigint, runner?: string) =>
  `replay: LEXLEGIS_SEED=${seed} npx --no -- lexlegis --law=${escape(name)}` + (runner ? ' --runner=' + runner : '');

/** Message, numbered steps and the replay line of a failed law, without indent. */
export function failureBody(r: Report, runner?: string): string[] {
  const steps = r.steps ?? [];
  return [
    ...lines(r.message ?? ''),
    ...(steps.length === 0
      ? ['no step ran']
      : steps.map((s, i) => {
          const input = Object.entries(s.input).map(([k, v]) => `${escape(k)}: ${escape(v)}`);
          return `${i + 1}. ${escape(s.action)}(${input.join(', ')})${s.rejected ? ' (rejected)' : ''}`;
        })),
    replayLine(r.name, r.seed, runner),
  ];
}

/** The failure block of a failed law. */
export function failureBlock(r: Report, runner?: string): string {
  return [`FAILED ${escape(r.name)} (${r.reason}), seed ${r.seed}, ${runs(r.runs)}`, ...failureBody(r, runner).map((l) => `  ${l}`)].join('\n');
}

/**
 * The text after a hook failure: the hook failure first, then the failure that the law found before it with
 * its seed, or else the seed (HK-5, HK-6).
 */
export function hookFailureText(cause: string, seed: bigint, found?: Report): string {
  if (!found) return [...lines(cause), `seed ${seed}`].join('\n');
  return [
    ...lines(cause),
    `failure before the stop (${found.reason}), seed ${seed}, ${runs(found.runs)}`,
    ...failureBody(found).map((l) => `  ${l}`),
  ].join('\n');
}

import type { Spec } from './gen.ts';
import type { Action, Law } from './law.ts';
import type { Declarations } from './validate.ts';

/** One drawn input. A choice stores the position in the list. */
export interface Arg {
  spec: Spec;
  v: number | boolean | string;
}
export interface Recorded {
  a: number;
  args: Arg[];
}
export interface Candidate {
  index: number;
  lists: (readonly unknown[] | undefined)[];
}
export interface NextStep {
  pick: number;
  args: Arg[];
}
export type Choose = (avail: Candidate[], actions: Action[]) => NextStep | null;

export type Reason = 'check' | 'error' | 'vacuous';
export interface Failure {
  reason: Reason;
  message: string;
  /** For `error`: the error type as JSON text, so two types compare as strings. */
  errType?: string;
}
export interface ReportStep {
  action: string;
  /** Each input name with the JSON text of its value (RP-6), in declared order. */
  input: Record<string, string>;
  rejected: boolean;
}
export interface Outcome {
  failure?: Failure;
  steps: ReportStep[];
  taken: Recorded[];
}
export interface Report {
  name: string;
  status: 'passed' | 'failed';
  reason?: Reason;
  message?: string;
  seed: bigint;
  runs: number;
  steps?: ReportStep[];
}

/** What the search saw of one action, for vacuity (EX-10). */
export interface ActionTally {
  name: string;
  available: number;
  selected: number;
  accepted: number;
  /** One rejection to quote, in the form of EX-7. */
  rejection?: string;
}
export interface Tally {
  actions: ActionTally[];
  /** The number of checks that verified something. */
  verified: number;
}
export interface Ctx {
  /** The law name, for hook failure messages. */
  name: string;
  /** Returns a checked new law object for a run. */
  factory: () => Law;
  count: number;
  tally: Tally;
  earlier: Declarations | null;
  /** Read once at test start (EX-5). */
  maxActions: number;
  /** Under Vitest, the count of `expect` calls (EX-9). */
  counter?: () => number;
}

/** An entry of `rejections()`. */
export type ErrorClass = abstract new (...args: any[]) => unknown;

import type { Reason } from './types.ts';

// The record that lawTest writes when LEXLEGIS_REPORT_DIR is set (ADR 0004, the Records section of the reporting PRD).

export type RecordState = 'started' | 'passed' | 'failed' | 'filtered' | 'did not run';

export interface RecordStep {
  action: string;
  /** Each input name with the JSON text of its value, encoded before the call (RP-6), in declared order. */
  input: Record<string, string>;
  rejected: boolean;
}

export interface LawRecord {
  law: string;
  /** The absolute path of the test file. */
  file: string;
  state: RecordState;
  /** Decimal digits, so no digit is lost above 2^53. */
  seed?: string;
  reason?: Reason;
  message?: string;
  runs?: number;
  steps?: RecordStep[];
  /** Why the law did not run. A `did not run` record also keeps a failure that the law found before a hook failure. */
  cause?: string;
}

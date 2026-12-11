import type { Outcome, Report } from './types.ts';

/**
 * A wrong declaration or a wrong use of the library. The law did not run (spec exit code 2).
 * `where` names the place, outer first, for example `law wallet` and `action withdraw`.
 */
export class ConfigurationError extends Error {
  override name = 'ConfigurationError';
  declare readonly where: readonly string[];
  declare readonly what: string;
  /** The best failure of the law, when the error came in the repeat or in shrinking (RS-7). */
  declare found: Report | undefined;

  constructor(what: string, where: readonly string[] = []) {
    const prefix = where.length > 0 ? where.join(', ') + ': ' : '';
    super(`lexlegis: configuration error: ${prefix}${what}`);
    // Not enumerable, so a runner that prints the error does not print this unescaped text from the law (RP-6).
    Object.defineProperties(this, {
      where: { value: where, enumerable: false },
      what: { value: what, enumerable: false },
      found: { value: undefined, writable: true, enumerable: false },
    });
  }

  /** The same error with `place` before the places it already names. */
  within(place: string): ConfigurationError {
    return new ConfigurationError(this.what, [place, ...this.where]);
  }
}

/**
 * A reset hook failed. The search stops (spec exit code 2). The message holds one line for each failed hook,
 * and the `cause` is the first value that a hook threw (HK-6).
 */
export class HookError extends Error {
  override name = 'HookError';
  /** The outcome of the body of the run, if the body ran to its end. */
  declare readonly run: Outcome | undefined;
  /** The failure that the law found before the hook failed: the run, the search run or the best sequence (HK-5). */
  declare found: Report | undefined;

  constructor(message: string, cause: unknown, run?: Outcome) {
    super(message, { cause });
    // Not enumerable, so a runner that prints the error does not print them.
    Object.defineProperties(this, {
      run: { value: run, enumerable: false },
      found: { value: undefined, writable: true, enumerable: false },
    });
  }
}

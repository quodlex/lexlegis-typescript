import { ConfigurationError } from './errors.ts';
import { describeThrown, show } from './thrown.ts';

/**
 * The law name of a class name (LA-7, ADR 0001): `BalanceNeverNegativeLaw` -> `balance_never_negative`.
 * Only a final `Law` is removed, `_` stays as written, and only ASCII letters, digits and `_` are allowed.
 */
export function lawName(className: string): string {
  // A class can replace `name` with a static member of any type.
  if (typeof className !== 'string') {
    throw new ConfigurationError(`the law class name must be a string, got ${show(className)}`);
  }
  if (className === '') {
    throw new ConfigurationError('the law class has no name. Declare it as a named class, for example class WalletLaw extends Law');
  }
  const where = [`class ${className}`];
  if (!/^\w+$/.test(className)) {
    throw new ConfigurationError('a law class name can hold only ASCII letters, digits and _', where);
  }
  const name = className
    .replace(/Law$/, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/([A-Z])(?=[A-Z][a-z])/g, '$1_')
    .toLowerCase();
  if (name === '') throw new ConfigurationError('the law name is empty, because the class name is only Law', where);
  return name;
}

/** The law name of a law object. A `name` or `constructor` getter that throws is a configuration error (RP-6). */
export function lawNameOf(law: object): string {
  let className: unknown;
  try {
    className = law.constructor.name;
  } catch (e) {
    throw new ConfigurationError(`reading the law class name threw ${describeThrown(e)}`);
  }
  return lawName(className as string);
}

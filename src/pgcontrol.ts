// The control statement rule of ADR 0006 for the pg adapter. Internal: no entry point exports it.

export type Control = 'begin' | 'commit' | 'rollback' | 'unsupported' | 'savepoint';

const controls = new Map<string, Control>();
for (const [kind, heads] of [
  ['begin', ['begin', 'start']],
  ['commit', ['commit', 'end']],
  ['rollback', ['rollback', 'abort']],
] as const) {
  for (const head of heads) {
    for (const tail of head === 'start' ? [' transaction'] : ['', ' work', ' transaction']) controls.set(head + tail, kind);
  }
}

// A comment, a quoted string or name, a dollar-quoted body, or `;`. Text in the first four is not a statement.
// In an E string a backslash escapes the next character. A `$` after a name character is part of the name.
// A block comment nests, as in PostgreSQL, so `statements` finds its end. As in PostgreSQL, a line comment ends at
// `\n` or `\r`, and any non-ASCII character is a name character.
const LINE_COMMENT = String.raw`--[^\n\r]*`;
const BLOCK_COMMENT = String.raw`\/\*[\s\S]*?\*\/`;
// Not after a name character, so a prefix or `$` that ends a name does not start a token.
const NOT_AFTER_NAME = String.raw`(?<![\w$\P{ASCII}])`;
const STRING = "'(?:[^']|'')*'";
const BACKSLASH_STRING = String.raw`'(?:[^'\\]|\\[\s\S]|'')*'`;
const QUOTED_NAME = '"(?:[^"]|"")*"';
const DOLLAR_BODY = String.raw`\$([A-Za-z_\P{ASCII}][\w\P{ASCII}]*)?\$[\s\S]*?\$\1\$`;
const tokens = (string: string) =>
  new RegExp(
    [LINE_COMMENT, BLOCK_COMMENT, `${NOT_AFTER_NAME}[Ee]${BACKSLASH_STRING}`, string, QUOTED_NAME, NOT_AFTER_NAME + DOLLAR_BODY, ';'].join('|'),
    'gu',
  );
const TOKEN = tokens(STRING);

// TOKEN as a server with standard_conforming_strings off reads it: a backslash escapes in every string.
const BACKSLASH_TOKEN = tokens(BACKSLASH_STRING);

/** A CREATE FUNCTION or CREATE PROCEDURE with a SQL-standard body, whose statements and END follow up to a lone `end`. */
const ATOMIC = /^create (or replace )?(function|procedure)\b.*\bbegin atomic\b/;

/**
 * The control statement rule of ADR 0006 (amendment 2026-12-10): each statement of the text, without comments, case
 * and surrounding white space. One statement is classified alone. Several, any of which is a control or savepoint
 * statement, are unsupported: the control statement would end the outer transaction.
 */
export function control(text: unknown): Control | undefined {
  if (typeof text !== 'string') return undefined;
  const kind = read(text, TOKEN);
  // The rule cannot know the server setting, so a text that the two readings split differently is refused.
  return !text.includes('\\') || read(text, BACKSLASH_TOKEN) === kind ? kind : 'unsupported';
}

function read(text: string, pattern: RegExp): Control | undefined {
  const parts: string[] = [];
  let atomic = false;
  for (const raw of statements(text, pattern)) {
    const p = raw.trim().replace(/\s+/g, ' ').toLowerCase();
    if (p === '') continue;
    if (atomic) {
      // A statement of a BEGIN ATOMIC body, or its END, belongs to the CREATE statement.
      parts[parts.length - 1] += `; ${p}`;
      atomic = p !== 'end';
      continue;
    }
    parts.push(p);
    // An empty body, BEGIN ATOMIC END, ends in the same statement.
    atomic = ATOMIC.test(p) && !/\bbegin atomic end$/.test(p);
  }
  if (parts.length === 1) return classify(parts[0] as string);
  return parts.some((p) => classify(p) !== undefined) ? 'unsupported' : undefined;
}

/** The statements of the text, with comments removed and each quoted text or body as `''`. */
function statements(text: string, pattern: RegExp): string[] {
  const token = new RegExp(pattern);
  let out = '';
  let from = 0;
  for (let m = token.exec(text); m; m = token.exec(text)) {
    out += text.slice(from, m.index);
    const t = m[0];
    if (t.startsWith('/*')) {
      token.lastIndex = blockCommentEnd(text, m.index);
      out += ' ';
    } else {
      out += replacement(t);
    }
    from = token.lastIndex;
  }
  return (out + text.slice(from)).split(';');
}

/** The index after the block comment that starts at `start`. A block comment nests. */
function blockCommentEnd(text: string, start: number): number {
  let depth = 0;
  let end = start;
  while (end < text.length) {
    if (text.startsWith('/*', end)) depth++;
    else if (text.startsWith('*/', end)) depth--;
    else {
      end++;
      continue;
    }
    end += 2;
    if (depth === 0) break;
  }
  return end;
}

/** What a token other than a block comment leaves in the statement text. */
function replacement(t: string): string {
  if (t === ';') return ';';
  if (t.startsWith('--')) return ' ';
  return "''";
}

function classify(t: string): Control | undefined {
  const exact = controls.get(t);
  if (exact) return exact;
  if (/^(savepoint|release|rollback( work| transaction)? to)\b/.test(t)) return 'savepoint';
  if (/^(begin|start transaction|(commit|end|rollback|abort)( work| transaction)? and)\b/.test(t)) return 'unsupported';
  return undefined;
}

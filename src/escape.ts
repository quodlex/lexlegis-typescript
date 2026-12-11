const hex = (unit: number) =>
  unit < 0x100 ? String.raw`\x${unit.toString(16).padStart(2, '0')}` : String.raw`\u${unit.toString(16).padStart(4, '0')}`;

/**
 * Escapes each control (`Cc`) and format (`Cf`) character and each lone surrogate in the JavaScript form:
 * `\xHH` below U+0100, otherwise `\uHHHH` for each UTF-16 unit (RP-6). With `lines`, a line break (`\n`) stays.
 * The core and the command use only this function, so text from a law can never act on a terminal.
 */
export function escape(text: string, lines = false): string {
  return text.replace(/[\p{Cc}\p{Cf}\p{Cs}]/gu, (ch) => {
    if (lines && ch === '\n') return ch;
    let out = '';
    for (let i = 0; i < ch.length; i++) out += hex(ch.charCodeAt(i));
    return out;
  });
}

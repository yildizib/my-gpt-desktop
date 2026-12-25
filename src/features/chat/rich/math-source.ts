/**
 * Prepares answer text for the math parser: `\(..\)` and `\[..\]` become dollar math, and a dollar
 * sign that is not the start of a formula (a price such as "$5 and $6") is escaped. Code is left
 * alone. A single-dollar formula follows the usual rule: nothing but text right after the opening
 * sign, nothing but text right before the closing one, and no digit right after the closing one.
 */
export function prepareMath(text: string): string {
  return text
    .split(/(```[\s\S]*?(?:```|$)|`[^`\n]*`)/)
    .map((part, index) => (index % 2 === 1 ? part : prepareOutsideCode(part)))
    .join("");
}

function prepareOutsideCode(text: string): string {
  const converted = text
    .replace(/\\\[([\s\S]+?)\\\]/g, (_, body: string) => `$$${body}$$`)
    .replace(/\\\(([^\n]+?)\\\)/g, (_, body: string) => `$${body}$`);
  let out = "";
  let i = 0;
  while (i < converted.length) {
    const char = converted[i];
    if (char === "\\" && converted[i + 1] === "$") {
      out += "\\$";
      i += 2;
    } else if (char === "$" && converted[i + 1] === "$") {
      const close = converted.indexOf("$$", i + 2);
      const end = close === -1 ? converted.length : close + 2;
      out += converted.slice(i, end);
      i = end;
    } else if (char === "$") {
      const close = singleDollarClose(converted, i);
      if (close === -1) {
        out += "\\$";
        i += 1;
      } else {
        out += converted.slice(i, close + 1);
        i = close + 1;
      }
    } else {
      out += char;
      i += 1;
    }
  }
  return out;
}

/** The index of the dollar that closes the formula opened at `open`, or -1 when it is not one. */
function singleDollarClose(text: string, open: number): number {
  const next = text[open + 1];
  if (next === undefined || /\s/.test(next)) return -1;
  for (let j = open + 1; j < text.length; j++) {
    const char = text[j];
    if (char === "\n") return -1;
    if (char === "\\") {
      j += 1;
    } else if (char === "$") {
      const before = text[j - 1];
      const after = text[j + 1];
      if (before === undefined || /\s/.test(before)) return -1;
      if (after !== undefined && /\d/.test(after)) return -1;
      return j;
    }
  }
  return -1;
}

export type VaultEntries = readonly (readonly [token: string, value: string])[];

export interface TextPart {
  text: string;
  /** Set when this part is a real value that is masked on its way out. */
  token?: string;
}

/** Longest value first, so a value that contains another is found as a whole. */
function byValueLength(entries: VaultEntries): [string, string][] {
  return [...entries]
    .map(([token, value]): [string, string] => [token, value])
    .sort((a, b) => b[1].length - a[1].length);
}

/** Splits a text into plain parts and the real values the vault masks. */
export function splitMasked(text: string, entries: VaultEntries): TextPart[] {
  const ordered = byValueLength(entries).filter(([, value]) => value !== "");
  const parts: TextPart[] = [];
  let plain = "";
  for (let position = 0; position < text.length; ) {
    const hit = ordered.find(([, value]) => text.startsWith(value, position));
    if (hit) {
      if (plain) parts.push({ text: plain });
      plain = "";
      parts.push({ text: hit[1], token: hit[0] });
      position += hit[1].length;
    } else {
      plain += text[position];
      position += 1;
    }
  }
  if (plain) parts.push({ text: plain });
  return parts;
}

/** The text as the model sees it: every real value replaced by its placeholder. */
export function maskText(text: string, entries: VaultEntries): string {
  return splitMasked(text, entries)
    .map((part) => part.token ?? part.text)
    .join("");
}

/** The placeholders whose real value appears in the text, once each, in order of appearance. */
export function tokensIn(text: string, entries: VaultEntries): [token: string, value: string][] {
  const seen = new Map<string, string>();
  for (const part of splitMasked(text, entries)) {
    if (part.token && !seen.has(part.token)) seen.set(part.token, part.text);
  }
  return [...seen.entries()];
}

export function kindOf(token: string): string {
  return token.replace(/^<|>$/g, "").split("_")[0]?.toLowerCase() ?? "";
}

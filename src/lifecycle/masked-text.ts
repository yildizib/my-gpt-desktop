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

/** What replaces a censored word: it is never restored, so it has no placeholder number. */
export const CENSORED_TEXT = "***";

/** The kind of a censored value: swear words are blanked out and never come back. */
export const CENSOR_KIND = "CENSOR";

export function isCensorToken(token: string): boolean {
  return token.startsWith(`<${CENSOR_KIND}_`);
}

/** What the model receives in place of a vault token. */
export function outgoingFor(token: string): string {
  return isCensorToken(token) ? CENSORED_TEXT : token;
}

/** The text as the model sees it: every real value replaced by its placeholder. */
export function maskText(text: string, entries: VaultEntries): string {
  return splitMasked(text, entries)
    .map((part) => (part.token ? outgoingFor(part.token) : part.text))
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

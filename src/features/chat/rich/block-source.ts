/**
 * Whether a block's source has its end: the closing fence of a fenced block, the closing `$$` of a
 * display formula. A block still being streamed has none yet. Indented code ends with its last line.
 */
export function blockClosed(source: string): boolean {
  const text = source.trimEnd();
  const fence = /^ {0,3}(`{3,}|~{3,})/.exec(text);
  if (fence?.[1]) {
    const lines = text.split("\n");
    const close = (lines[lines.length - 1] ?? "").trim();
    return lines.length > 1 && close.startsWith(fence[1]) && /^(`+|~+)$/.test(close);
  }
  if (text.startsWith("$$")) return text.length >= 4 && text.endsWith("$$");
  return true;
}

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

/** A link or footnote definition: the parts of an answer that point at it must be parsed with it. */
const DEFINITION = /^ {0,3}\[[^\]\n]+\]:/m;

/**
 * Splits answer text into parts that parse the same alone as together: a part ends at a blank line
 * outside a code fence and a display formula, when the next line starts at the margin (so a list
 * item's indented paragraph stays with its item). Text with a link or footnote definition stays
 * whole. A streamed answer only grows at its end, so every part but the last is final and is not
 * parsed again on the next delta (E27-C15).
 */
export function splitBlocks(text: string): string[] {
  if (DEFINITION.test(text)) return [text];
  const parts: string[] = [];
  let current: string[] = [];
  let fence: string | null = null;
  let formula = false;
  let afterBlank = false;
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (fence === null && !formula && afterBlank && /^\S/.test(line) && current.length > 0) {
      parts.push(`${current.join("\n")}\n`);
      current = [];
    }
    current.push(line);
    if (fence !== null) {
      if (trimmed.startsWith(fence) && /^(`+|~+)$/.test(trimmed)) fence = null;
    } else if (formula) {
      if (trimmed.endsWith("$$")) formula = false;
    } else {
      const open = /^ {0,3}(`{3,}|~{3,})/.exec(line);
      if (open?.[1]) fence = open[1];
      else if (trimmed.startsWith("$$") && !(trimmed.length >= 4 && trimmed.endsWith("$$"))) {
        formula = true;
      }
    }
    afterBlank = trimmed === "";
  }
  parts.push(current.join("\n"));
  return parts;
}

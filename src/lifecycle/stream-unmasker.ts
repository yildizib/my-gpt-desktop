import type { MaskVault } from "./mask-vault";

/** Longest partial placeholder worth holding back; anything longer cannot become a placeholder. */
const MAX_HELD = 64;
const PARTIAL_PLACEHOLDER = /^<(?:[A-Z][A-Z0-9]*(?:_\d*)?)?$/;

/**
 * Restores placeholders in a streamed answer. A placeholder can arrive in pieces (`<EMA` + `IL_1>`),
 * so a possible partial one at the end of a chunk is held until the next chunk or the end.
 */
export class StreamUnmasker {
  private held = "";

  constructor(private readonly vault: Pick<MaskVault, "unmask">) {}

  /** The text that is safe to show after this chunk. */
  push(chunk: string): string {
    const text = this.held + chunk;
    const cut = this.partialStart(text);
    this.held = text.slice(cut);
    return this.vault.unmask(text.slice(0, cut));
  }

  /** At the end of the stream: whatever is still held never became a placeholder. */
  end(): string {
    const rest = this.held;
    this.held = "";
    return this.vault.unmask(rest);
  }

  private partialStart(text: string): number {
    const start = text.lastIndexOf("<");
    if (start === -1) return text.length;
    const tail = text.slice(start);
    return tail.length <= MAX_HELD && PARTIAL_PLACEHOLDER.test(tail) ? start : text.length;
  }
}

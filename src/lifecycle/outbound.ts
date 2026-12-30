import type { Message } from "../lib/chat-types";
import { createBasicMasker } from "./basic-masker";
import { HookPipeline } from "./hook-pipeline";
import { addLocalFindings, createKnownValueMasker, type LocalModelMasking } from "./local-masker";
import type { MaskVault } from "./mask-vault";
import type { MaskingRule } from "./masking-rules";

/** A tool call as it travels to the model: the arguments are JSON text. */
export interface OutboundToolCall {
  id: string;
  name: string;
  arguments: string;
}

export interface OutboundMessage {
  role: string;
  content: string;
  /** Set on an assistant message that asked for tools. */
  toolCalls?: OutboundToolCall[];
  /** Set on a tool message: the call it answers. */
  toolCallId?: string;
}

/** A gate refused the request, so nothing was sent. */
export class OutboundBlockedError extends Error {
  constructor(reason: string, hookId: string) {
    super(`The request was blocked by "${hookId}": ${reason}`);
    this.name = "OutboundBlockedError";
  }
}

/** How many messages are masked before the screen gets a turn (E25-C5): a long chat must not freeze it. */
const YIELD_EVERY = 25;

/**
 * Masked text by original text, per vault. The same text masks to the same output as long as the
 * vault and the rules are the same, so a long chat does not mask its whole history on every request.
 * A new value in the vault (or other rules) starts the cache again.
 */
const maskedCache = new WeakMap<
  MaskVault,
  { size: number; rules: readonly MaskingRule[] | undefined; texts: Map<string, string> }
>();

function cacheFor(vault: MaskVault, rules: readonly MaskingRule[] | undefined) {
  const size = vault.entries().length;
  const found = maskedCache.get(vault);
  if (found && found.size === size && found.rules === rules) return found.texts;
  const texts = new Map<string, string>();
  maskedCache.set(vault, { size, rules, texts });
  return texts;
}

/**
 * The messages that leave the machine. With masking on, the whole history is masked again on every
 * request (ADR 0002); with it off, the messages go as typed. Gates may still refuse the request.
 */
export async function buildOutbound(options: {
  history: Pick<Message, "role" | "text">[];
  vault: MaskVault;
  maskingEnabled: boolean;
  pipeline?: HookPipeline;
  /** A local model that finds more to mask; only used while masking is on. */
  localModel?: LocalModelMasking | null;
  /** The rules of the built-in masker; the defaults when not given. */
  rules?: readonly MaskingRule[];
}): Promise<OutboundMessage[]> {
  const pipeline = options.pipeline ?? new HookPipeline();
  if (options.maskingEnabled) {
    const basicMasker = createBasicMasker(options.vault, "input:transform", options.rules);
    pipeline.register(basicMasker);
    pipeline.register(createKnownValueMasker(options.vault));
    // only the newest user message is new; older ones are covered by the values already in the vault
    const newest = [...options.history].reverse().find((message) => message.role === "user");
    if (options.localModel && newest) {
      // the code filter goes first and the model only sees what is left, so it can add but never take over
      const codeFiltered = await basicMasker.run(newest.text);
      await addLocalFindings(options.vault, codeFiltered, options.localModel);
    }
  }

  // only the built-in masking is cached; a custom pipeline may do anything
  const cache =
    options.maskingEnabled && !options.pipeline ? cacheFor(options.vault, options.rules) : null;
  const messages: OutboundMessage[] = [];
  let transformed = 0;
  for (const message of options.history) {
    let content = cache?.get(message.text);
    if (content === undefined) {
      if (transformed++ % YIELD_EVERY === YIELD_EVERY - 1) await new Promise((r) => setTimeout(r));
      content = await pipeline.runTransform("input:transform", message.text);
      // a value found while masking changes the vault, which starts the cache again at the next request
      cache?.set(message.text, content);
    }
    messages.push({ role: message.role, content });
  }
  const outcome = await pipeline.runGate("request:before", messages);
  if (!outcome.allowed) throw new OutboundBlockedError(outcome.reason, outcome.hookId);
  await options.vault.flush();
  return messages;
}

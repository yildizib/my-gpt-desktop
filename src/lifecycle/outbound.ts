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

  const messages: OutboundMessage[] = [];
  for (const message of options.history) {
    messages.push({
      role: message.role,
      content: await pipeline.runTransform("input:transform", message.text),
    });
  }
  const outcome = await pipeline.runGate("request:before", messages);
  if (!outcome.allowed) throw new OutboundBlockedError(outcome.reason, outcome.hookId);
  await options.vault.flush();
  return messages;
}

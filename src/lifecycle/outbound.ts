import type { Message } from "../lib/chat-types";
import { createBasicMasker } from "./basic-masker";
import { HookPipeline } from "./hook-pipeline";
import type { MaskVault } from "./mask-vault";

export interface OutboundMessage {
  role: string;
  content: string;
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
}): Promise<OutboundMessage[]> {
  const pipeline = options.pipeline ?? new HookPipeline();
  if (options.maskingEnabled) pipeline.register(createBasicMasker(options.vault));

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

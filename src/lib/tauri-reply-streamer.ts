import { Channel, invoke } from "@tauri-apps/api/core";
import type { ReplyStreamer } from "./chat-types";
import { loadLocalModelSettings } from "./local-model-settings";
import { type ProviderEvent, textOfEvent } from "./provider-events";

/** Streams the answer through the Rust core, which reads the chat, adds the API key and calls the provider. */
export const tauriReplyStreamer: ReplyStreamer = {
  async stream({ chatId, outbound }, signal, onDelta, onToolCall, onUsage) {
    const streamId = crypto.randomUUID();
    const channel = new Channel<ProviderEvent>();
    channel.onmessage = (event) => {
      const text = textOfEvent(event);
      if (text !== null) onDelta(text);
      if (event.type === "tool_call") {
        onToolCall?.({ id: event.id, name: event.name, arguments: event.arguments });
      }
      if (event.type === "usage") {
        onUsage?.({ input: event.input_tokens, output: event.output_tokens });
      }
    };
    const cancel = () => void invoke("cancel_stream", { streamId });
    signal.addEventListener("abort", cancel, { once: true });
    try {
      // where a local chat is answered; the core ignores it for every cloud model
      const { address, allowRemote, allowCloud } = loadLocalModelSettings();
      await invoke("stream_reply", {
        chatId,
        streamId,
        outbound,
        local: { address, allowRemote, allowCloud },
        onEvent: channel,
      });
    } finally {
      signal.removeEventListener("abort", cancel);
    }
  },
};

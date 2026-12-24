import { Channel, invoke } from "@tauri-apps/api/core";
import type { ReplyStreamer } from "./chat-types";
import { type ProviderEvent, textOfEvent } from "./provider-events";

/** Streams the answer through the Rust core, which reads the chat, adds the API key and calls the provider. */
export const tauriReplyStreamer: ReplyStreamer = {
  async stream({ chatId, outbound }, signal, onDelta) {
    const streamId = crypto.randomUUID();
    const channel = new Channel<ProviderEvent>();
    channel.onmessage = (event) => {
      const text = textOfEvent(event);
      if (text !== null) onDelta(text);
    };
    const cancel = () => void invoke("cancel_stream", { streamId });
    signal.addEventListener("abort", cancel, { once: true });
    try {
      await invoke("stream_reply", { chatId, streamId, outbound, onEvent: channel });
    } finally {
      signal.removeEventListener("abort", cancel);
    }
  },
};

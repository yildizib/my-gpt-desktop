import type { ReplyStreamer } from "./chat-types";

/** Stands in until a provider is connected (E02 T04). Sending reports a clear, actionable error. */
export const noProviderStreamer: ReplyStreamer = {
  async stream() {
    throw new Error("No provider is connected yet. Add one in Settings, then try again.");
  },
};

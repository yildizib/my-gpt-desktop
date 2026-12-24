/** The normalized events the Rust core sends for a streaming answer (see src-tauri/src/provider). */
export type ProviderEvent =
  | { type: "text_delta"; text: string }
  | { type: "tool_call"; id: string; name: string; arguments: string }
  | { type: "usage"; input_tokens: number; output_tokens: number }
  | { type: "done" };

/** The visible text carried by an event, or null. Tool calls and usage arrive with E05 and E02 T05. */
export function textOfEvent(event: ProviderEvent): string | null {
  return event.type === "text_delta" ? event.text : null;
}

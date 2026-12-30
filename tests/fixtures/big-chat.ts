import type { MockMessage } from "../screen/tauri-mock";

/** A line of plain prose; repeated to reach a size. */
const LINE = "The quick brown fox jumps over the lazy dog while the build runs. ";

/**
 * A long conversation for the performance checks of E25: `count` messages that alternate between
 * the user and the assistant. Every `bigEvery`-th message is about `bigBytes` long and has a code
 * block, the rest are short.
 */
export function bigChatMessages(
  chatId: string,
  count = 2000,
  bigEvery = 50,
  bigBytes = 50_000,
): MockMessage[] {
  return Array.from({ length: count }, (_, index) => {
    const big = index % bigEvery === bigEvery - 1;
    const text = big
      ? `Big message ${index}\n\n\`\`\`ts\n${"const value = compute(input);\n".repeat(
          Math.ceil(bigBytes / 60),
        )}\`\`\`\n\n${LINE.repeat(Math.ceil(bigBytes / 2 / LINE.length))}`
      : `Message ${index}: ${LINE}`;
    return { id: index + 1, chatId, role: index % 2 ? "assistant" : "user", text };
  });
}

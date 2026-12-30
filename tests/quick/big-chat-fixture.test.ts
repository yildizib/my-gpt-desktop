import { describe, expect, it } from "vitest";
import { bigChatMessages } from "../fixtures/big-chat";

describe("E25_C1 the big chat fixture", () => {
  const messages = bigChatMessages("c1");

  it("has 2000 messages that alternate between the user and the assistant", () => {
    expect(messages).toHaveLength(2000);
    expect(messages.slice(0, 4).map((item) => item.role)).toEqual([
      "user",
      "assistant",
      "user",
      "assistant",
    ]);
    expect(new Set(messages.map((item) => item.id)).size).toBe(2000);
  });

  it("has some messages of about 50 KB and the rest short", () => {
    const big = messages.filter((item) => item.text.length > 40_000);
    expect(big.length).toBeGreaterThanOrEqual(20);
    expect(messages.filter((item) => item.text.length < 200).length).toBeGreaterThan(1500);
  });
});

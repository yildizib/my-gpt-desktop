import { describe, expect, it } from "vitest";
import { connectionCards } from "../../src/features/settings/connections";
import { createMemoryChatApi } from "../fakes/memory-chat-api";

describe("Auth methods", () => {
  it("E04_C4 the UI reads the declared auth methods and shows one card per method in that order", async () => {
    const methods = await createMemoryChatApi().listAuthMethods("openai");

    expect(methods).toEqual(["oauth", "apiKey"]);
    expect(connectionCards(methods)).toEqual(["oauth", "apiKey"]);
    expect(connectionCards(["apiKey", "apiKey"])).toEqual(["apiKey"]);
    expect(connectionCards([])).toEqual([]);
  });
});

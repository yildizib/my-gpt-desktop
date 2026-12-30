import { describe, expect, it } from "vitest";
import { textOfEvent } from "../../src/lib/provider-events";
import { createAppStore } from "../../src/store/app-store";
import { chat, createMemoryChatApi, scriptedStreamer } from "../fakes/memory-chat-api";

async function storeWithChat() {
  const api = createMemoryChatApi({ chats: [chat("c1", "First")] });
  const store = createAppStore(api, scriptedStreamer([]));
  await store.getState().load();
  return store;
}

describe("Provider events and models", () => {
  it("E02_C17 only text deltas carry visible text; other normalized events carry none", () => {
    expect(textOfEvent({ type: "text_delta", text: "Hi" })).toBe("Hi");
    expect(textOfEvent({ type: "usage", input_tokens: 1, output_tokens: 2 })).toBeNull();
    expect(textOfEvent({ type: "tool_call", id: "1", name: "n", arguments: "{}" })).toBeNull();
    expect(textOfEvent({ type: "done" })).toBeNull();
  });

  it("E02_C17 the available models are loaded for the model selector", async () => {
    const store = await storeWithChat();

    expect(store.getState().models.map((model) => model.id)).toEqual(["gpt-5", "gpt-4.1"]);
  });

  it("E02_C26 choosing a model in the header saves it on the chat", async () => {
    const store = await storeWithChat();

    await store.getState().setModel("c1", "gpt-4.1");

    expect(store.getState().chats[0]?.model).toBe("gpt-4.1");
  });

  it("E02_C20 a failed request shows an error and the next message still works", async () => {
    const api = createMemoryChatApi({ chats: [chat("c1", "First")] });
    let attempts = 0;
    const store = createAppStore(api, {
      async stream(_request, _signal, onDelta) {
        attempts++;
        if (attempts === 1)
          throw new Error("The provider rejected the API key. Check it in Settings.");
        onDelta("Works now");
      },
    });
    await store.getState().load();

    await store.getState().sendMessage("Hi");
    expect(store.getState().answerErrors.c1).toContain("rejected the API key");

    await store.getState().sendMessage("Again");
    expect(store.getState().answerErrors).toEqual({});
    expect(api.saved[api.saved.length - 1]?.text).toBe("Works now");
  });
});

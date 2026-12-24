import { describe, expect, it } from "vitest";
import { createAppStore } from "../../src/store/app-store";
import { createMemoryChatApi, scriptedStreamer } from "../fakes/memory-chat-api";

describe("a model list that cannot be loaded", () => {
  it("still opens the app, shows the error and offers no made-up models", async () => {
    const api = createMemoryChatApi();
    api.listModels = async () => {
      throw "Could not load the model list of your ChatGPT account.";
    };
    const store = createAppStore(api, scriptedStreamer([]));

    await store.getState().load();

    expect(store.getState().models).toEqual([]);
    expect(store.getState().error).toContain("model list");
    expect(store.getState().activeChatId).not.toBeNull();
  });
});

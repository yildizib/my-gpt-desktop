import { describe, expect, it } from "vitest";
import { createAppStore } from "../../src/store/app-store";
import { chat, createMemoryChatApi, scriptedStreamer } from "../fakes/memory-chat-api";

describe("ChatGPT sign-in and models", () => {
  it("E04_C13 the sign-in status follows signing in and out", async () => {
    const api = createMemoryChatApi();

    expect(await api.oauthStatus()).toEqual({ signedIn: false, email: null });
    expect((await api.oauthSignIn()).signedIn).toBe(true);
    expect(await api.oauthSignOut()).toBe(true);
    expect((await api.oauthStatus()).signedIn).toBe(false);
  });

  it("E04_C13 a chat whose model is gone from the refreshed list moves to the first model", async () => {
    const api = createMemoryChatApi({ chats: [chat("c1", "First", { model: "retired-model" })] });
    const store = createAppStore(api, scriptedStreamer([]));
    await store.getState().load();

    await store.getState().refreshModels();

    expect(store.getState().chats[0]?.model).toBe("gpt-5");
  });

  it("E04_C13 a chat whose model is still offered keeps it", async () => {
    const api = createMemoryChatApi({ chats: [chat("c1", "First", { model: "gpt-4.1" })] });
    const store = createAppStore(api, scriptedStreamer([]));
    await store.getState().load();

    await store.getState().refreshModels();

    expect(store.getState().chats[0]?.model).toBe("gpt-4.1");
  });
});

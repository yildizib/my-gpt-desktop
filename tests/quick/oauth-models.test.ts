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

describe("Claude API key", () => {
  it("E04_C15 a Claude key is kept per provider and does not touch the OpenAI key", async () => {
    const api = createMemoryChatApi();

    await api.saveApiKey("anthropic", "sk-ant-test");

    expect(await api.hasApiKey("anthropic")).toBe(true);
    expect(await api.hasApiKey("openai")).toBe(false);
    expect(await api.listAuthMethods("anthropic")).toEqual(["apiKey"]);
  });
});

describe("Google sign-in for Gemini", () => {
  it("E04_C26 sign-in needs a saved client and follows signing in and out", async () => {
    const api = createMemoryChatApi();

    await expect(api.googleSignIn()).rejects.toThrow("client ID");
    await api.googleSaveClient("1-a.apps.googleusercontent.com", "secret");
    expect((await api.googleSignIn()).signedIn).toBe(true);
    expect(await api.googleSignOut()).toBe(true);
    expect(await api.googleStatus()).toEqual({
      clientConfigured: true,
      signedIn: false,
      email: null,
    });
  });

  it("E04_C26 a client ID of the wrong shape is refused", async () => {
    const api = createMemoryChatApi();

    await expect(api.googleSaveClient("nope", "secret")).rejects.toThrow();
    expect((await api.googleStatus()).clientConfigured).toBe(false);
  });
});

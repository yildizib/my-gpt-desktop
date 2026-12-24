import { describe, expect, it } from "vitest";
import { createAppStore } from "../../src/store/app-store";
import { createMemoryChatApi, scriptedStreamer } from "../fakes/memory-chat-api";

describe("E04_C20 the connection dots when a keychain read fails", () => {
  it("still marks OpenAI as connected when the Google status cannot be read", async () => {
    const api = createMemoryChatApi();
    await api.oauthSignIn();
    api.googleStatus = async () => {
      throw "keychain access denied";
    };
    const store = createAppStore(api, scriptedStreamer([]));

    await store.getState().load();

    expect(store.getState().connections).toEqual({ openai: true, gemini: false, claude: false });
  });
});

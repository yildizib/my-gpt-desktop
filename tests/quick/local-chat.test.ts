import { describe, expect, it } from "vitest";
import type { ReplyStreamer } from "../../src/lib/chat-types";
import { isLocalModel } from "../../src/lib/local-models";
import { VaultRegistry, type VaultStorage } from "../../src/lifecycle/mask-vault";
import { createAppStore } from "../../src/store/app-store";
import { createMemoryChatApi } from "../fakes/memory-chat-api";

const noStorage: VaultStorage = { entries: async () => [], save: async () => undefined };

function setup(model: string) {
  const requests: Parameters<ReplyStreamer["stream"]>[0][] = [];
  const streamer: ReplyStreamer = {
    async stream(request, _signal, onDelta) {
      requests.push(request);
      onDelta("ok");
    },
  };
  let asked = 0;
  const api = createMemoryChatApi({
    chats: [
      {
        id: "c1",
        projectId: null,
        folderId: null,
        title: "Chat",
        titleSource: "user",
        model,
        pinned: false,
      },
    ],
  });
  const store = createAppStore(api, streamer, {
    registry: new VaultRegistry(noStorage),
    maskingEnabled: true,
    localModel: () => ({
      ask: async () => {
        asked += 1;
        return "[]";
      },
      skill: "",
    }),
  });
  return { api, store, requests, asked: () => asked };
}

describe("E08_C17 a local chat is answered by the local model", () => {
  it("recognises local model ids", () => {
    expect(isLocalModel("ollama:llama3.2:3b")).toBe(true);
    expect(isLocalModel("gpt-5")).toBe(false);
  });

  it("sends the text as typed: it stays on this computer, so there is nothing to mask or to ask", async () => {
    const { store, requests, asked } = setup("ollama:llama3.2:3b");
    await store.getState().load();
    await store.getState().sendMessage("mail dana@acme.example");

    expect(requests[0]?.outbound?.messages).toEqual([
      { role: "user", content: "mail dana@acme.example" },
    ]);
    expect(asked()).toBe(0);
  });

  it("still masks a cloud chat as before", async () => {
    const { store, requests } = setup("gpt-5");
    await store.getState().load();
    await store.getState().sendMessage("mail dana@acme.example");
    expect(requests[0]?.outbound?.messages).toEqual([{ role: "user", content: "mail <EMAIL_1>" }]);
  });
});

describe("E08_C19 a local chat is never moved to a cloud model", () => {
  it("keeps its model when Ollama cannot be reached and the model list has no local models", async () => {
    const { api, store } = setup("ollama:llama3.2:3b");
    await store.getState().load();
    await store.getState().refreshModels();

    expect(store.getState().chats[0]?.model).toBe("ollama:llama3.2:3b");
    expect((await api.listChats())[0]?.model).toBe("ollama:llama3.2:3b");
  });
});

import { describe, expect, it } from "vitest";
import type { ReplyStreamer } from "../../src/lib/chat-types";
import { cleanTitle } from "../../src/lifecycle/chat-title";
import { VaultRegistry, type VaultStorage } from "../../src/lifecycle/mask-vault";
import { createAppStore } from "../../src/store/app-store";
import { createMemoryChatApi } from "../fakes/memory-chat-api";

const noStorage: VaultStorage = { entries: async () => [], save: async () => undefined };

function setup(model: string, titleReply: string | Error) {
  const titleRequests: Parameters<ReplyStreamer["stream"]>[0][] = [];
  const streamer: ReplyStreamer = {
    async stream(request, _signal, onDelta) {
      if (request.outbound?.withoutTools) {
        titleRequests.push(request);
        if (titleReply instanceof Error) throw titleReply;
        onDelta(titleReply);
        return;
      }
      onDelta("The answer.");
    },
  };
  const api = createMemoryChatApi({
    chats: [
      {
        id: "c1",
        projectId: null,
        folderId: null,
        title: "New chat",
        titleSource: "default",
        model,
        pinned: false,
      },
    ],
  });
  const store = createAppStore(api, streamer, {
    registry: new VaultRegistry(noStorage),
    maskingEnabled: true,
  });
  return { api, store, titleRequests };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

describe("E12_C22 the title text is cleaned", () => {
  it("drops quotes, a label and a full stop, keeps the first line, and cuts to 60 characters", () => {
    expect(cleanTitle('"Trip plan."')).toBe("Trip plan");
    expect(cleanTitle("Title: Trip plan\nmore text")).toBe("Trip plan");
    expect(cleanTitle("   \n  ")).toBe("");
    expect(cleanTitle("x".repeat(90))).toHaveLength(60);
  });
});

describe("E12_C20 the first answer names the chat", () => {
  it("gives the chat the title the model made", async () => {
    const { api, store } = setup("gpt-5", "Trip plan");
    await store.getState().load();
    await store.getState().sendMessage("plan a trip");
    await settle();
    const chat = (await api.listChats())[0];
    expect(chat?.title).toBe("Trip plan");
    expect(chat?.titleSource).toBe("auto");
    expect(store.getState().chats[0]?.title).toBe("Trip plan");
  });
});

describe("E12_C21 a title is never overridden", () => {
  it("keeps the AI title on a second message and a user title always", async () => {
    const { api, store, titleRequests } = setup("gpt-5", "First");
    await store.getState().load();
    await store.getState().sendMessage("one");
    await settle();
    await store.getState().sendMessage("two");
    await settle();
    expect(titleRequests).toHaveLength(1);
    await api.renameChat("c1", "Mine");
    expect((await api.listChats())[0]?.title).toBe("Mine");
  });
});

describe("E12_C22 title requests are private and silent", () => {
  it("masks the text, and a failure changes nothing and shows no error", async () => {
    const ok = setup("gpt-5", "Mail");
    await ok.store.getState().load();
    await ok.store.getState().sendMessage("mail dana@acme.example");
    await settle();
    const text = JSON.stringify(ok.titleRequests[0]?.outbound?.messages);
    expect(text).not.toContain("dana@acme.example");

    const bad = setup("gpt-5", new Error("down"));
    await bad.store.getState().load();
    await bad.store.getState().sendMessage("hello");
    await settle();
    expect((await bad.api.listChats())[0]?.title).toBe("New chat");
    expect(bad.store.getState().error).toBeNull();
  });

  it("asks the local model for a local chat and sends no mask", async () => {
    const { titleRequests, store } = setup("ollama:llama3.2:3b", "Mail");
    await store.getState().load();
    await store.getState().sendMessage("mail dana@acme.example");
    await settle();
    expect(JSON.stringify(titleRequests[0]?.outbound?.messages)).toContain("dana@acme.example");
  });
});

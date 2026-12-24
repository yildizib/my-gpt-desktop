import { describe, expect, it } from "vitest";
import type { ReplyStreamer } from "../../src/lib/chat-types";
import { createAppStore } from "../../src/store/app-store";
import { chat, createMemoryChatApi, project, scriptedStreamer } from "../fakes/memory-chat-api";

function storeWith(
  chats = [chat("c1", "First"), chat("c2", "Second")],
  streamer: ReplyStreamer = scriptedStreamer([]),
) {
  const api = createMemoryChatApi({ projects: [project("p1", "Infra")], chats });
  return { api, store: createAppStore(api, streamer) };
}

describe("Application store", () => {
  it("E02_C8 moving a chat to a project and out of it updates the tree data without a restart", async () => {
    const { store } = storeWith();
    await store.getState().load();

    await store.getState().moveChat("c1", "p1");
    expect(store.getState().chats.find((item) => item.id === "c1")?.projectId).toBe("p1");
    expect(store.getState().expandedProjectIds).toContain("p1");

    await store.getState().moveChat("c1", null);
    expect(store.getState().chats.find((item) => item.id === "c1")?.projectId).toBeNull();
  });

  it("E02_C9 pinning a chat is reflected in the chat list", async () => {
    const { store } = storeWith();
    await store.getState().load();

    await store.getState().togglePinned("c2");
    expect(store.getState().chats.find((item) => item.id === "c2")?.pinned).toBe(true);

    await store.getState().togglePinned("c2");
    expect(store.getState().chats.find((item) => item.id === "c2")?.pinned).toBe(false);
  });

  it("E02_C10 searching by message text narrows the matches and clearing the search restores them", async () => {
    const { api, store } = storeWith();
    api.setSearchText("c2", "nginx logs");
    await store.getState().load();

    await store.getState().setSearch("nginx");
    expect(store.getState().matchingChatIds).toEqual(["c2"]);

    await store.getState().setSearch("");
    expect(store.getState().matchingChatIds).toBeNull();
  });

  it("E02_C22 a new chat is created, listed first and opened", async () => {
    const { store } = storeWith();
    await store.getState().load();

    await store.getState().newChat();

    const { chats, activeChatId } = store.getState();
    expect(chats[0]?.title).toBe("New chat");
    expect(activeChatId).toBe(chats[0]?.id);
  });

  it("E02_C23 deleting the open chat opens another chat", async () => {
    const { store } = storeWith();
    await store.getState().load();
    expect(store.getState().activeChatId).toBe("c1");

    await store.getState().deleteChat("c1");

    expect(store.getState().chats.map((item) => item.id)).toEqual(["c2"]);
    expect(store.getState().activeChatId).toBe("c2");
  });

  it("E02_C23 deleting the last chat opens a new empty chat", async () => {
    const { store } = storeWith([chat("only", "Only chat")]);
    await store.getState().load();

    await store.getState().deleteChat("only");

    const { chats, activeChatId } = store.getState();
    expect(chats).toHaveLength(1);
    expect(chats[0]?.title).toBe("New chat");
    expect(activeChatId).toBe(chats[0]?.id);
  });

  it("an empty database starts with one new chat", async () => {
    const { store } = storeWith([]);
    await store.getState().load();
    expect(store.getState().chats).toHaveLength(1);
  });

  it("loading twice at the same time creates only one starting chat", async () => {
    const { store } = storeWith([]);

    await Promise.all([store.getState().load(), store.getState().load()]);

    expect(store.getState().chats).toHaveLength(1);
  });

  it("a failing storage call is reported in the store instead of crashing", async () => {
    const api = createMemoryChatApi();
    api.listProjects = async () => {
      throw new Error("database is locked");
    };
    const store = createAppStore(api, scriptedStreamer([]));

    await store.getState().load();

    expect(store.getState().error).toBe("database is locked");
  });
});

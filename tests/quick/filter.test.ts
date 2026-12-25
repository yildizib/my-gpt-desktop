import { describe, expect, it } from "vitest";
import { visibleChatIds } from "../../src/features/sidebar/tree";
import { createAppStore } from "../../src/store/app-store";
import { chat, createMemoryChatApi, scriptedStreamer } from "../fakes/memory-chat-api";

const chats = [chat("c1", "One"), chat("c2", "Two"), chat("c3", "Three")];
const links = [
  { chatId: "c1", tagId: "a" },
  { chatId: "c1", tagId: "b" },
  { chatId: "c2", tagId: "a" },
];

describe("E12_C12 the tag filter keeps the chats that have all chosen tags", () => {
  it("shows everything (null) while no filter and no search is active", () => {
    expect(visibleChatIds(chats, links, null, [])).toBeNull();
  });

  it("keeps a chat only when it has every chosen tag", () => {
    expect([...(visibleChatIds(chats, links, null, ["a"]) ?? [])]).toEqual(["c1", "c2"]);
    expect([...(visibleChatIds(chats, links, null, ["a", "b"]) ?? [])]).toEqual(["c1"]);
    expect([...(visibleChatIds(chats, links, null, ["zzz"]) ?? [])]).toEqual([]);
  });

  it("E12_C13 combines the filter with the search result", () => {
    expect([...(visibleChatIds(chats, links, ["c2", "c3"], ["a"]) ?? [])]).toEqual(["c2"]);
    expect([...(visibleChatIds(chats, links, ["c3"], []) ?? [])]).toEqual(["c3"]);
  });
});

describe("E12_C12_E12_C14 the store keeps the tag filter and clears it with the search", () => {
  it("toggles tags, drops a deleted tag from the filter and clears both", async () => {
    const api = createMemoryChatApi({
      chats,
      tags: [{ id: "a", name: "A", color: "#111111" }],
      chatTags: links,
    });
    const store = createAppStore(api, scriptedStreamer([]));
    await store.getState().load();
    store.getState().toggleTagFilter("a");
    expect(store.getState().tagFilter).toEqual(["a"]);
    store.getState().toggleTagFilter("a");
    expect(store.getState().tagFilter).toEqual([]);

    store.getState().toggleTagFilter("a");
    await store.getState().setSearch("one");
    await store.getState().clearFilter();
    expect(store.getState().tagFilter).toEqual([]);
    expect(store.getState().searchQuery).toBe("");
    expect(store.getState().matchingChatIds).toBeNull();

    store.getState().toggleTagFilter("a");
    await store.getState().deleteTag("a");
    expect(store.getState().tagFilter).toEqual([]);
  });
});

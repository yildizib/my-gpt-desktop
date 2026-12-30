import { describe, expect, it } from "vitest";
import { nextTagColor, TAG_COLORS } from "../../src/features/tags/palette";
import { createAppStore } from "../../src/store/app-store";
import { chat, createMemoryChatApi, scriptedStreamer } from "../fakes/memory-chat-api";

function setup() {
  const api = createMemoryChatApi({ chats: [chat("c1", "One"), chat("c2", "Two")] });
  return createAppStore(api, scriptedStreamer([]));
}

describe("E12_C9 tags are made, added to and removed from chats, renamed and deleted", () => {
  it("makes a tag for a chat in one step and lists it", async () => {
    const store = setup();
    await store.getState().load();
    await store.getState().createTag("Urgent", "#ff0000", "c1");
    const [tag] = store.getState().tags;
    expect(tag?.name).toBe("Urgent");
    expect(store.getState().chatTags).toEqual([{ chatId: "c1", tagId: tag?.id }]);
  });

  it("adds a tag to another chat and removes it again", async () => {
    const store = setup();
    await store.getState().load();
    await store.getState().createTag("Urgent", "#ff0000");
    const id = store.getState().tags[0]?.id ?? "";
    await store.getState().addChatTag("c2", id);
    expect(store.getState().chatTags).toHaveLength(1);
    await store.getState().removeChatTag("c2", id);
    expect(store.getState().chatTags).toEqual([]);
    expect(store.getState().tags).toHaveLength(1);
  });

  it("renames, recolours and deletes a tag from every chat", async () => {
    const store = setup();
    await store.getState().load();
    await store.getState().createTag("Idea", "#00ff00", "c1");
    const id = store.getState().tags[0]?.id ?? "";
    await store.getState().addChatTag("c2", id);
    await store.getState().updateTag(id, "Plan", "#0000ff");
    expect(store.getState().tags[0]).toEqual({ id, name: "Plan", color: "#0000ff" });
    await store.getState().deleteTag(id);
    expect(store.getState().tags).toEqual([]);
    expect(store.getState().chatTags).toEqual([]);
    expect(store.getState().chats).toHaveLength(2);
  });
});

describe("E12_C10 tag names are unique and colours are handed out in turn", () => {
  it("shows the reason when the name is taken", async () => {
    const store = setup();
    await store.getState().load();
    expect(await store.getState().createTag("Work", "#111111")).toBe(true);
    expect(await store.getState().createTag("work", "#222222")).toBe(false);
    expect(store.getState().error).toContain("already a tag");
    expect(store.getState().tags).toHaveLength(1);
  });

  it("gives each new tag the next colour and starts over after the last", () => {
    expect(nextTagColor(0)).toBe(TAG_COLORS[0]);
    expect(nextTagColor(1)).toBe(TAG_COLORS[1]);
    expect(nextTagColor(TAG_COLORS.length)).toBe(TAG_COLORS[0]);
  });
});

describe("E12_C11 tags are read back when the app starts", () => {
  it("loads the saved tags and their chats", async () => {
    const api = createMemoryChatApi({
      chats: [chat("c1", "One")],
      tags: [{ id: "t1", name: "Saved", color: "#123456" }],
      chatTags: [{ chatId: "c1", tagId: "t1" }],
    });
    const store = createAppStore(api, scriptedStreamer([]));
    await store.getState().load();
    expect(store.getState().tags.map((tag) => tag.name)).toEqual(["Saved"]);
    expect(store.getState().chatTags).toEqual([{ chatId: "c1", tagId: "t1" }]);
  });
});

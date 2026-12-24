import { describe, expect, it } from "vitest";
import { projectOptions } from "../../src/features/chat/project-options";
import type { Project } from "../../src/lib/chat-types";
import { createAppStore } from "../../src/store/app-store";
import { createMemoryChatApi, scriptedStreamer } from "../fakes/memory-chat-api";

const projects: Project[] = Array.from({ length: 8 }, (_, index) => ({
  id: `p${index}`,
  name: index === 6 ? "Research notes" : `Project ${index}`,
  instructions: "",
  defaultModel: "",
}));

describe("E02_C34 the project list", () => {
  it("shows only the first five projects and says how many are hidden", () => {
    const { shown, hidden } = projectOptions(projects, "");
    expect(shown).toHaveLength(5);
    expect(hidden).toBe(3);
  });

  it("searches all projects, not only the visible ones", () => {
    const { shown, hidden } = projectOptions(projects, "  research ");
    expect(shown.map((project) => project.name)).toEqual(["Research notes"]);
    expect(hidden).toBe(0);
  });
});

describe("E02_C33 renaming a chat", () => {
  async function loadedStore() {
    const api = createMemoryChatApi();
    const store = createAppStore(api, scriptedStreamer([]));
    await store.getState().load();
    return store;
  }

  it("saves the trimmed title", async () => {
    const store = await loadedStore();
    const id = store.getState().activeChatId as string;
    await store.getState().renameChat(id, "  Trip plan ");
    expect(store.getState().chats.find((chat) => chat.id === id)?.title).toBe("Trip plan");
  });

  it("refuses an empty title and keeps the old one", async () => {
    const store = await loadedStore();
    const id = store.getState().activeChatId as string;
    const before = store.getState().chats.find((chat) => chat.id === id)?.title;
    await store.getState().renameChat(id, "   ");
    expect(store.getState().error).not.toBeNull();
    expect(store.getState().chats.find((chat) => chat.id === id)?.title).toBe(before);
  });
});

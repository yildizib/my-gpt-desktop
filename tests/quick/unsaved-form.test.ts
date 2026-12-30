import { describe, expect, it } from "vitest";
import { createAppStore } from "../../src/store/app-store";
import { chat, createMemoryChatApi, project, scriptedStreamer } from "../fakes/memory-chat-api";

async function settingsStore() {
  const api = createMemoryChatApi({
    projects: [project("p1", "Infra")],
    chats: [chat("c1", "First"), chat("c2", "Second")],
  });
  const store = createAppStore(api, scriptedStreamer([]));
  await store.getState().load();
  store.getState().openSettings();
  store.getState().setSettingsTab("tools");
  return store;
}

type Store = Awaited<ReturnType<typeof settingsStore>>;

const WAYS_OUT: [string, (store: Store) => unknown, (store: Store) => boolean][] = [
  ["a chat", (s) => s.getState().openChat("c2"), (s) => s.getState().view === "chat"],
  ["a project", (s) => s.getState().openProject("p1"), (s) => s.getState().view === "project"],
  ["New chat", (s) => s.getState().newChat(), (s) => s.getState().chats.length === 3],
  ["a new project", (s) => s.getState().createProject(), (s) => s.getState().projects.length === 2],
  [
    "a settings tab",
    (s) => s.getState().setSettingsTab("tags"),
    (s) => s.getState().settingsTab === "tags",
  ],
  ["a sub-tab", (s) => s.getState().setToolsTab("mcp"), (s) => s.getState().toolsTab === "mcp"],
];

describe("E20_C7 leaving a form with unsaved changes", () => {
  it.each(WAYS_OUT)("E20_C7 %s waits for the answer and then opens", async (_, leave, arrived) => {
    const store = await settingsStore();
    store.getState().setUnsavedForm(true);

    await leave(store);
    expect(arrived(store)).toBe(false);
    expect(store.getState().pendingLeave).not.toBeNull();

    store.getState().answerLeave(true);
    await expect.poll(() => arrived(store)).toBe(true);
    expect(store.getState().pendingLeave).toBeNull();
  });

  it.each(WAYS_OUT)("E20_C7 %s is not opened after Keep editing", async (_, leave, arrived) => {
    const store = await settingsStore();
    store.getState().setUnsavedForm(true);

    await leave(store);
    store.getState().answerLeave(false);

    expect(arrived(store)).toBe(false);
    expect(store.getState().pendingLeave).toBeNull();
    expect(store.getState().unsavedForm).toBe(true);
  });

  it.each(WAYS_OUT)("E20_C7 %s opens at once without changes", async (_, leave, arrived) => {
    const store = await settingsStore();
    await leave(store);
    expect(arrived(store)).toBe(true);
    expect(store.getState().pendingLeave).toBeNull();
  });

  it("E20_C7 choosing the tab that is already open asks nothing", async () => {
    const store = await settingsStore();
    store.getState().setUnsavedForm(true);
    store.getState().setSettingsTab("tools");
    store.getState().setToolsTab("ssh");
    expect(store.getState().pendingLeave).toBeNull();
  });
});

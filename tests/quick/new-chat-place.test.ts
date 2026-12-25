import { describe, expect, it } from "vitest";
import { createAppStore } from "../../src/store/app-store";
import { chat, createMemoryChatApi, project, scriptedStreamer } from "../fakes/memory-chat-api";

function setup() {
  const api = createMemoryChatApi({
    projects: [project("p1", "Infra")],
    folders: [
      { id: "f1", name: "Runbooks", parentId: null, projectId: "p1" },
      { id: "f2", name: "Loose", parentId: null, projectId: null },
    ],
    chats: [
      { ...chat("c1", "In folder"), folderId: "f1", projectId: "p1" },
      chat("c2", "Standalone"),
    ],
  });
  return createAppStore(api, scriptedStreamer([]));
}

const newest = (store: ReturnType<typeof setup>) => store.getState().chats[0];

describe("E12_C16 a new chat starts in the selected project or folder", () => {
  it("starts in a folder and takes its project", async () => {
    const store = setup();
    await store.getState().load();
    store.getState().selectPlace({ kind: "folder", id: "f1" });
    await store.getState().newChat();
    expect(newest(store)?.folderId).toBe("f1");
    expect(newest(store)?.projectId).toBe("p1");
    expect(store.getState().activeChatId).toBe(newest(store)?.id);
  });

  it("starts in a project, outside any folder", async () => {
    const store = setup();
    await store.getState().load();
    store.getState().selectPlace({ kind: "project", id: "p1" });
    await store.getState().newChat();
    expect(newest(store)?.projectId).toBe("p1");
    expect(newest(store)?.folderId).toBeNull();
  });

  it("opens the place in the tree so the new chat is visible", async () => {
    const store = setup();
    await store.getState().load();
    store.setState({ expandedProjectIds: [], expandedFolderIds: [] });
    store.getState().selectPlace({ kind: "folder", id: "f1" });
    await store.getState().newChat();
    expect(store.getState().expandedFolderIds).toContain("f1");
    expect(store.getState().expandedProjectIds).toContain("p1");
  });

  it("starts standalone when nothing is selected", async () => {
    const store = setup();
    await store.getState().load();
    store.getState().selectPlace(null);
    await store.getState().newChat();
    expect(newest(store)?.projectId).toBeNull();
    expect(newest(store)?.folderId).toBeNull();
  });

  it("ignores a selected place that was deleted meanwhile", async () => {
    const store = setup();
    await store.getState().load();
    store.getState().selectPlace({ kind: "folder", id: "gone" });
    await store.getState().newChat();
    expect(newest(store)?.folderId).toBeNull();
    expect(store.getState().error).toBeNull();
  });
});

describe("E12_C17 the selection follows the open chat", () => {
  it("selects the folder, the project or nothing from the chat that is opened", async () => {
    const store = setup();
    await store.getState().load();
    store.getState().openChat("c1");
    expect(store.getState().selectedPlace).toEqual({ kind: "folder", id: "f1" });
    store.getState().openChat("c2");
    expect(store.getState().selectedPlace).toBeNull();
  });

  it("selects the place of a chat that was just made", async () => {
    const store = setup();
    await store.getState().load();
    store.getState().selectPlace({ kind: "project", id: "p1" });
    await store.getState().newChat();
    expect(store.getState().selectedPlace).toEqual({ kind: "project", id: "p1" });
  });
});

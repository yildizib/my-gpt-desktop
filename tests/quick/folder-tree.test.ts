import { describe, expect, it } from "vitest";
import { destinationBlock, moveDestinations } from "../../src/features/sidebar/moves";
import {
  buildSidebarTree,
  folderDeleteBlock,
  folderDepth,
  folderHeight,
  folderMoveBlock,
  folderPath,
} from "../../src/features/sidebar/tree";
import type { Folder } from "../../src/lib/chat-types";
import { createAppStore, type OpenState } from "../../src/store/app-store";
import { chat, createMemoryChatApi, project, scriptedStreamer } from "../fakes/memory-chat-api";

const folder = (
  id: string,
  name: string,
  parentId: string | null = null,
  projectId: string | null = null,
): Folder => ({ id, name, parentId, projectId });

const inFolder = (id: string, folderId: string | null, projectId: string | null = null) => ({
  ...chat(id, `Chat ${id}`),
  folderId,
  projectId,
});

describe("E12_C5 the sidebar tree nests folders under projects and under the standalone chats", () => {
  const projects = [project("p1", "Infra")];
  const folders = [
    folder("fa", "Reports", null, "p1"),
    folder("fb", "2026", "fa", "p1"),
    folder("fz", "Zed"),
    folder("fc", "alpha"),
  ];
  const chats = [
    inFolder("c1", "fb", "p1"),
    inFolder("c2", null, "p1"),
    inFolder("c3", "fz"),
    inFolder("c4", null),
  ];

  it("puts each chat in its folder and counts the chats below a folder", () => {
    const tree = buildSidebarTree(projects, chats, null, folders);
    const group = tree.projects[0];
    expect(group?.chatCount).toBe(2);
    expect(group?.chats.map((item) => item.id)).toEqual(["c2"]);
    expect(group?.folders[0]?.folder.name).toBe("Reports");
    expect(group?.folders[0]?.chatCount).toBe(1);
    expect(group?.folders[0]?.folders[0]?.chats.map((item) => item.id)).toEqual(["c1"]);
    expect(tree.standaloneChats.map((item) => item.id)).toEqual(["c4"]);
  });

  it("lists folders by name without caring about the case", () => {
    const tree = buildSidebarTree(projects, chats, null, folders);
    expect(tree.standaloneFolders.map((node) => node.folder.name)).toEqual(["alpha", "Zed"]);
  });

  it("keeps empty folders visible and hides the ones without a match while searching", () => {
    const withEmpty = [...folders, folder("fe", "Empty")];
    expect(
      buildSidebarTree(projects, chats, null, withEmpty).standaloneFolders.map(
        (node) => node.folder.name,
      ),
    ).toContain("Empty");
    const found = buildSidebarTree(projects, chats, new Set(["c3"]), withEmpty);
    expect(found.standaloneFolders.map((node) => node.folder.name)).toEqual(["Zed"]);
    expect(found.projects).toEqual([]);
  });
});

describe("E12_C6 a folder with something in it cannot be deleted, and the reason is given", () => {
  const folders = [folder("a", "A"), folder("b", "B", "a"), folder("c", "C")];

  it("refuses a folder with folders in it", () => {
    expect(folderDeleteBlock(folders, [], "a")).toContain("folders in it");
  });

  it("refuses a folder with chats in it", () => {
    expect(folderDeleteBlock(folders, [inFolder("c1", "c")], "c")).toContain("chats in it");
  });

  it("allows an empty folder", () => {
    expect(folderDeleteBlock(folders, [], "b")).toBeNull();
  });
});

describe("E12_C7 a folder cannot be moved into itself or its own children or too deep", () => {
  const folders = [
    folder("a", "A"),
    folder("b", "B", "a"),
    folder("c", "C", "b"),
    folder("x", "X"),
    folder("y", "Y", "x"),
    folder("z", "Z", "y"),
  ];

  it("measures the levels", () => {
    expect(folderDepth(folders, "c")).toBe(3);
    expect(folderHeight(folders, "a")).toBe(3);
    expect(folderPath(folders, "c")).toBe("A / B / C");
  });

  it("refuses itself and its own children", () => {
    expect(folderMoveBlock(folders, "a", "a")).toContain("itself");
    expect(folderMoveBlock(folders, "a", "c")).toContain("itself");
  });

  it("refuses a move that makes the tree deeper than 3 levels", () => {
    expect(folderMoveBlock(folders, "x", "c")).toContain("3 levels");
    expect(folderMoveBlock(folders, "z", "x")).toBeNull();
  });

  it("offers every place in the Move to list and marks the blocked ones", () => {
    const options = moveDestinations([project("p1", "Infra")], folders, {
      kind: "folder",
      id: "a",
    });
    const labels = options.map((option) => option.label);
    expect(labels.slice(0, 2)).toEqual(["Chats (no project)", "Infra"]);
    expect(labels).not.toContain("Chats / A");
    expect(options.find((option) => option.label === "Chats / A / B")?.blocked).toContain("itself");
    expect(
      destinationBlock(folders, { kind: "chat", id: "c1" }, { kind: "folder", id: "c" }),
    ).toBeNull();
  });
});

describe("E12_C5 the open and closed folders are kept between runs", () => {
  function setup(saved: OpenState | null) {
    const api = createMemoryChatApi({
      projects: [project("p1", "Infra")],
      folders: [folder("f1", "Reports"), folder("f2", "Gone")],
      chats: [chat("c1", "First")],
    });
    const writes: OpenState[] = [];
    const store = createAppStore(api, scriptedStreamer([]), {
      registry: undefined as never,
      maskingEnabled: false,
      openState: { load: () => saved, save: (state) => writes.push(state) },
    });
    return { store, writes };
  }

  it("starts with every project open when nothing was saved", async () => {
    const { store } = setup(null);
    await store.getState().load();
    expect(store.getState().expandedProjectIds).toEqual(["p1"]);
    expect(store.getState().expandedFolderIds).toEqual([]);
  });

  it("restores what was saved and forgets what no longer exists", async () => {
    const { store } = setup({ projectIds: [], folderIds: ["f1", "missing"] });
    await store.getState().load();
    expect(store.getState().expandedProjectIds).toEqual([]);
    expect(store.getState().expandedFolderIds).toEqual(["f1"]);
  });

  it("saves every change of the open state", async () => {
    const { store, writes } = setup(null);
    await store.getState().load();
    store.getState().toggleFolder("f1");
    store.getState().toggleProject("p1");
    expect(writes[writes.length - 1]).toEqual({ projectIds: [], folderIds: ["f1"] });
  });
});

describe("E12_C6_E12_C7 the store keeps folders and chats in step", () => {
  it("makes, renames, moves and deletes a folder and sorts a chat into it", async () => {
    const api = createMemoryChatApi({
      projects: [project("p1", "Infra")],
      chats: [chat("c1", "One")],
    });
    const store = createAppStore(api, scriptedStreamer([]));
    await store.getState().load();

    await store.getState().createFolder("Reports", null, "p1");
    const created = store.getState().folders[0];
    expect(created?.projectId).toBe("p1");
    expect(store.getState().expandedProjectIds).toContain("p1");

    await store.getState().renameFolder(created?.id ?? "", "Docs");
    expect(store.getState().folders[0]?.name).toBe("Docs");

    await store.getState().setChatFolder("c1", created?.id ?? "");
    expect(store.getState().chats.find((item) => item.id === "c1")?.folderId).toBe(created?.id);
    expect(store.getState().expandedFolderIds).toContain(created?.id);

    await store.getState().moveChat("c1", null);
    await store.getState().deleteFolder(created?.id ?? "");
    expect(store.getState().folders).toEqual([]);
  });
});

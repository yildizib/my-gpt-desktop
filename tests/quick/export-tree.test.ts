import { describe, expect, it } from "vitest";
import { DEFAULT_EXPORT } from "../../src/lifecycle/export-chat";
import { safeFileName, UniqueNames } from "../../src/lifecycle/export-names";
import { VaultRegistry, type VaultStorage } from "../../src/lifecycle/mask-vault";
import { createAppStore } from "../../src/store/app-store";
import { createMemoryChatApi } from "../fakes/memory-chat-api";

const noStorage: VaultStorage = { entries: async () => [], save: async () => undefined };
const chat = (id: string, title: string, projectId: string | null, folderId: string | null) => ({
  id,
  projectId,
  folderId,
  title,
  titleSource: "user" as const,
  model: "gpt-5",
  pinned: false,
});

async function setup() {
  const api = createMemoryChatApi({
    projects: [{ id: "p1", name: "Acme: Q1", instructions: "", defaultModel: "gpt-5" }],
    folders: [
      { id: "f1", name: "Sales", parentId: null, projectId: "p1" },
      { id: "f2", name: "EU/West", parentId: "f1", projectId: "p1" },
    ],
    tags: [{ id: "t1", name: "urgent", color: "#ff0000" }],
    chatTags: [{ chatId: "c1", tagId: "t1" }],
    chats: [
      chat("c1", "Offer", "p1", "f1"),
      chat("c2", "Offer", "p1", "f1"),
      chat("c3", "Deep: dive?", "p1", "f2"),
      chat("c4", "Loose", "p1", null),
    ],
  });
  await api.addMessage("c1", "user", "mail dana@acme.example");
  await api.addMessage("c3", "user", "hello");
  const store = createAppStore(
    api,
    { stream: async () => undefined },
    {
      registry: new VaultRegistry(noStorage),
      maskingEnabled: true,
      choosePath: async () => "/tmp/out.zip",
    },
  );
  await store.getState().load();
  return { api, store };
}

describe("E15_C4 a folder or project exports as a ZIP with its structure and a manifest", () => {
  it("keeps the folders, one file per chat, and lists chats, folders and tags", async () => {
    const { api, store } = await setup();
    expect(await store.getState().exportPlace({ kind: "project", id: "p1" }, DEFAULT_EXPORT)).toBe(
      "saved",
    );
    const write = api.written[0];
    expect(write?.asZip).toBe(true);
    const paths = write?.entries.map((entry) => entry.path).sort();
    expect(paths).toEqual([
      "Loose.md",
      "Sales/EU_West/Deep_ dive_.md",
      "Sales/Offer (2).md",
      "Sales/Offer.md",
      "manifest.json",
    ]);
    const manifest = JSON.parse(write?.entries.find((e) => e.path === "manifest.json")?.text ?? "");
    expect(manifest.chats).toHaveLength(4);
    expect(manifest.folders.map((f: { path: string }) => f.path).sort()).toEqual([
      "Sales",
      "Sales/EU_West",
    ]);
    expect(manifest.tags).toEqual(["urgent"]);
    expect(manifest.chats.find((c: { id: string }) => c.id === "c1").tags).toEqual(["urgent"]);
  });

  it("exports only a folder and the folders below it", async () => {
    const { api, store } = await setup();
    await store.getState().exportPlace({ kind: "folder", id: "f1" }, DEFAULT_EXPORT);
    const paths = api.written[0]?.entries.map((entry) => entry.path).sort();
    expect(paths).toEqual(["EU_West/Deep_ dive_.md", "Offer (2).md", "Offer.md", "manifest.json"]);
  });

  it("masks the messages by default", async () => {
    const { api, store } = await setup();
    await store.getState().exportPlace({ kind: "project", id: "p1" }, DEFAULT_EXPORT);
    expect(JSON.stringify(api.written[0]?.entries)).not.toContain("dana@acme.example");
    await store
      .getState()
      .exportPlace({ kind: "project", id: "p1" }, { ...DEFAULT_EXPORT, masked: false });
    expect(JSON.stringify(api.written[1]?.entries)).toContain("dana@acme.example");
  });
});

describe("E15_C5 files in an export", () => {
  async function withFile() {
    const made = await setup();
    const added = await made.api.addAttachment(
      "c3",
      "n.txt",
      new TextEncoder().encode("numbers dana@acme.example").buffer,
    );
    await made.api.linkAttachments([added.id], 2);
    return { ...made, added };
  }
  const entry = (
    written: { entries: { path: string; text?: string; attachmentId?: string }[] } | undefined,
    path: string,
  ) => written?.entries.find((item) => item.path === path);

  it("puts the originals in a files folder and links the chat file to its own, in a raw export", async () => {
    const { api, store, added } = await withFile();
    await store
      .getState()
      .exportPlace(
        { kind: "project", id: "p1" },
        { ...DEFAULT_EXPORT, masked: false, includeFiles: true },
      );
    const written = api.written[0];
    expect(entry(written, "files/Deep_ dive_/n.txt")).toEqual({
      path: "files/Deep_ dive_/n.txt",
      attachmentId: added.id,
    });
    expect(entry(written, "Sales/EU_West/Deep_ dive_.md")?.text).toContain(
      "](../../files/Deep_ dive_/n.txt)",
    );
  });

  it("holds no original and no private value in a masked export", async () => {
    const { api, store } = await withFile();
    await store
      .getState()
      .exportPlace({ kind: "project", id: "p1" }, { ...DEFAULT_EXPORT, includeFiles: true });
    const written = api.written[0];
    expect(written?.entries.some((item) => item.attachmentId !== undefined)).toBe(false);
    expect(JSON.stringify(written?.entries)).not.toContain("dana@acme.example");
    expect(entry(written, "files/Deep_ dive_/n.txt.txt")?.text).toContain("<EMAIL_");
  });
});

describe("E15_C6 names that are not valid file names", () => {
  it("replaces forbidden characters, reserved names and empty names", () => {
    expect(safeFileName('a/b\\c:d*e?f"g<h>i|j')).toBe("a_b_c_d_e_f_g_h_i_j");
    expect(safeFileName("CON")).toBe("_CON");
    expect(safeFileName("...")).toBe("untitled");
    expect(safeFileName("name. ")).toBe("name");
    expect(safeFileName("x".repeat(300)).length).toBeLessThanOrEqual(80);
  });

  it("gives two equal names, even in another case, different names", () => {
    const names = new UniqueNames();
    expect([
      names.take("Plan", ".md"),
      names.take("plan", ".md"),
      names.take("Plan", ".md"),
    ]).toEqual(["Plan.md", "plan (2).md", "Plan (3).md"]);
  });
});

describe("E15_C7 a large export shows progress and lets the window breathe", () => {
  it("reports progress chat by chat and ends with no progress shown", async () => {
    const chats = Array.from({ length: 300 }, (_, i) => chat(`x${i}`, `Chat ${i}`, null, null));
    const api = createMemoryChatApi({
      projects: [{ id: "p1", name: "Big", instructions: "", defaultModel: "gpt-5" }],
      chats: chats.map((c) => ({ ...c, projectId: "p1" })),
    });
    const store = createAppStore(
      api,
      { stream: async () => undefined },
      {
        registry: new VaultRegistry(noStorage),
        maskingEnabled: true,
        choosePath: async () => "/tmp/big.zip",
      },
    );
    await store.getState().load();
    const seen: number[] = [];
    const stop = store.subscribe((state) => {
      if (state.exportProgress) seen.push(state.exportProgress.done);
    });
    await store.getState().exportPlace({ kind: "project", id: "p1" }, DEFAULT_EXPORT);
    stop();
    expect(seen.length).toBeGreaterThan(100);
    expect(seen[seen.length - 1]).toBe(300);
    expect(store.getState().exportProgress).toBeNull();
    expect(api.written[0]?.entries).toHaveLength(301);
  });
});

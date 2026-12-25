import { describe, expect, it } from "vitest";
import { buildChatExport, DEFAULT_EXPORT } from "../../src/lifecycle/export-chat";
import { MaskVault, VaultRegistry, type VaultStorage } from "../../src/lifecycle/mask-vault";
import { DEFAULT_RULES } from "../../src/lifecycle/masking-rules";
import { createAppStore } from "../../src/store/app-store";
import { createMemoryChatApi } from "../fakes/memory-chat-api";

const noStorage: VaultStorage = { entries: async () => [], save: async () => undefined };
const chat = {
  id: "c1",
  projectId: null,
  folderId: null,
  title: "Plan: Q1/Q2?",
  titleSource: "user" as const,
  model: "gpt-5",
  pinned: false,
};
const messages = [
  {
    id: 1,
    chatId: "c1",
    role: "user" as const,
    text: "mail dana@acme.example\n```ts\nlet a = 1;\n```",
  },
  { id: 2, chatId: "c1", role: "assistant" as const, text: "ok dana@acme.example" },
];

async function build(options: Partial<typeof DEFAULT_EXPORT> = {}, withFile = false) {
  const vault = await MaskVault.open("c1", noStorage);
  return buildChatExport(
    {
      chat,
      messages,
      attachments: withFile
        ? [
            { id: "a1", chatId: "c1", name: "notes.txt", kind: "text", size: 1, messageId: 1 },
            { id: "a2", chatId: "c1", name: "p.png", kind: "image", size: 1, messageId: 1 },
          ]
        : [],
      textOf: async () => "numbers for dana@acme.example",
      masking: { vault, rules: DEFAULT_RULES },
      exportedAt: new Date("2026-03-04T10:00:00Z"),
    },
    { ...DEFAULT_EXPORT, ...options },
  );
}

describe("E15_C1 a chat exports as Markdown or JSON, masked by default", () => {
  it("writes the title, the date, each role and the code block, with placeholders", async () => {
    const built = await build();
    const text = built.entries[0]?.text ?? "";
    expect(built.fileName).toBe("Plan_ Q1_Q2_.md");
    expect(text).toContain("# Plan: Q1/Q2?");
    expect(text).toContain("2026-03-04");
    expect(text).toContain("## You");
    expect(text).toContain("## Assistant");
    expect(text).toContain("```ts\nlet a = 1;\n```");
    expect(text).not.toContain("dana@acme.example");
    expect(text).toContain("<EMAIL_1>");
  });

  it("keeps the real values in a raw export", async () => {
    const built = await build({ masked: false });
    expect(built.entries[0]?.text).toContain("dana@acme.example");
  });

  it("writes every message as JSON with its fields", async () => {
    const built = await build({ format: "json" });
    const data = JSON.parse(built.entries[0]?.text ?? "");
    expect(built.fileName).toBe("Plan_ Q1_Q2_.json");
    expect(data.chat.title).toBe("Plan: Q1/Q2?");
    expect(data.masked).toBe(true);
    expect(data.messages).toHaveLength(2);
    expect(data.messages[0]).toMatchObject({ id: 1, role: "user" });
    expect(JSON.stringify(data)).not.toContain("dana@acme.example");
  });
});

describe("E15_C3 attachments are included next to the chat file or left out", () => {
  it("leaves them out by default", async () => {
    const built = await build({}, true);
    expect(built.asZip).toBe(false);
    expect(built.entries).toHaveLength(1);
  });

  it("puts the originals in a files folder in a raw export and links them", async () => {
    const built = await build({ masked: false, includeFiles: true }, true);
    expect(built.asZip).toBe(true);
    expect(built.fileName).toBe("Plan_ Q1_Q2_.zip");
    expect(built.entries.map((e) => e.path)).toEqual([
      "Plan_ Q1_Q2_.md",
      "files/notes.txt",
      "files/p.png",
    ]);
    expect(built.entries[1]).toEqual({ path: "files/notes.txt", attachmentId: "a1" });
    expect(built.entries[0]?.text).toContain("[notes.txt](files/notes.txt)");
  });

  it("holds only the masked text of documents in a masked export, never an original or an image", async () => {
    const built = await build({ includeFiles: true }, true);
    expect(built.entries.map((e) => e.path)).toEqual(["Plan_ Q1_Q2_.md", "files/notes.txt.txt"]);
    expect(built.entries.every((e) => e.attachmentId === undefined)).toBe(true);
    expect(JSON.stringify(built.entries)).not.toContain("dana@acme.example");
  });
});

describe("E15_C2 the export goes where the user chooses and a failure says why", () => {
  function setup(path: string | null) {
    const api = createMemoryChatApi({ chats: [chat] });
    const store = createAppStore(
      api,
      { stream: async () => undefined },
      {
        registry: new VaultRegistry(noStorage),
        maskingEnabled: true,
        choosePath: async () => path,
      },
    );
    return { api, store };
  }

  it("writes to the chosen path and tells where", async () => {
    const { api, store } = setup("/tmp/plan.md");
    await store.getState().load();
    expect(await store.getState().exportChat("c1", DEFAULT_EXPORT)).toBe("saved");
    expect(api.written[0]?.target).toBe("/tmp/plan.md");
    expect(store.getState().exportNotice).toBe("Saved to /tmp/plan.md");
  });

  it("writes nothing when the save window is closed", async () => {
    const { api, store } = setup(null);
    await store.getState().load();
    expect(await store.getState().exportChat("c1", DEFAULT_EXPORT)).toBe("cancelled");
    expect(api.written).toHaveLength(0);
    expect(store.getState().error).toBeNull();
  });

  it("shows why a write failed", async () => {
    const { store } = setup("/unwritable/plan.md");
    await store.getState().load();
    expect(await store.getState().exportChat("c1", DEFAULT_EXPORT)).toBe("cancelled");
    expect(store.getState().error).toContain("could not write");
  });
});

describe("E15_C10 a masked export holds placeholders for values of the vault and the rules", () => {
  it("masks a value that only the chat's vault knows, in messages and in file text, with no original file", async () => {
    const vault = await MaskVault.open("c1", noStorage);
    vault.mask("PERSON", "Dana Keller");
    const built = await buildChatExport(
      {
        chat,
        messages: [{ id: 1, chatId: "c1", role: "user", text: "Dana Keller at 10.0.0.7" }],
        attachments: [
          { id: "a1", chatId: "c1", name: "n.txt", kind: "text", size: 1, messageId: 1 },
        ],
        textOf: async () => "owner Dana Keller",
        masking: { vault, rules: DEFAULT_RULES },
        exportedAt: new Date("2026-03-04T10:00:00Z"),
      },
      { ...DEFAULT_EXPORT, includeFiles: true },
    );
    const all = JSON.stringify(built.entries);
    expect(all).not.toContain("Dana Keller");
    expect(all).not.toContain("10.0.0.7");
    expect(all).toContain("<PERSON_1>");
    expect(built.entries.every((entry) => entry.attachmentId === undefined)).toBe(true);
  });
});

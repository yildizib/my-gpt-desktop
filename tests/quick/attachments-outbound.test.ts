import { describe, expect, it } from "vitest";
import type { ReplyStreamer } from "../../src/lib/chat-types";
import {
  appendFiles,
  MAX_REQUEST_FILE_BYTES,
  requestFilesTooBig,
} from "../../src/lifecycle/attachments-outbound";
import { VaultRegistry, type VaultStorage } from "../../src/lifecycle/mask-vault";
import { createAppStore } from "../../src/store/app-store";
import { createMemoryChatApi } from "../fakes/memory-chat-api";

const noStorage: VaultStorage = { entries: async () => [], save: async () => undefined };

describe("E13_C17 files are added to the message they belong to", () => {
  it("puts a document below its message as labelled text and gives an image its position", () => {
    const result = appendFiles(
      [
        { role: "user", content: "read this" },
        { role: "assistant", content: "ok" },
        { role: "user", content: "and this" },
      ],
      [{ id: 1 }, { id: 2 }, { id: 3 }],
      new Map([
        [1, [{ id: "a", name: "a.txt", text: "hello" }]],
        [3, [{ id: "b", name: "p.png", image: { mime: "image/png", data: "QUJD" } }]],
      ]),
      (file) => file.text ?? "",
    );
    expect(result.messages[0]?.content).toBe(
      "read this\n\n[File: a.txt]\nhello\n[End of file: a.txt]",
    );
    expect(result.messages[1]?.content).toBe("ok");
    expect(result.messages[2]?.content).toBe("and this\n\n[Image: p.png]");
    expect(result.images).toEqual([{ index: 2, mime: "image/png", data: "QUJD" }]);
  });
});

describe("E13_C18 the files of a request are limited", () => {
  const file = (size: number) => ({
    id: "a",
    chatId: "c",
    name: "f",
    kind: "text" as const,
    size,
    messageId: null,
  });
  it("accepts a total at the limit and refuses one above it with the reason", () => {
    expect(requestFilesTooBig([file(MAX_REQUEST_FILE_BYTES)])).toBeNull();
    expect(requestFilesTooBig([file(MAX_REQUEST_FILE_BYTES), file(1)])).toContain("at most 30 MB");
  });
});

function setup() {
  const requests: Parameters<ReplyStreamer["stream"]>[0][] = [];
  const streamer: ReplyStreamer = {
    async stream(request, _signal, onDelta) {
      requests.push(request);
      onDelta("ok");
    },
  };
  const api = createMemoryChatApi({
    chats: [
      {
        id: "c1",
        projectId: null,
        folderId: null,
        title: "Chat",
        titleSource: "user",
        model: "gpt-5",
        pinned: false,
      },
    ],
  });
  const store = createAppStore(api, streamer, {
    registry: new VaultRegistry(noStorage),
    maskingEnabled: true,
  });
  const file = (name: string, text: string) => new File([text], name);
  return { api, store, requests, file };
}

describe("E13_C17 a message carries its files", () => {
  it("sends the masked text of a document, links the file to the message and clears the waiting list", async () => {
    const { store, requests, file } = setup();
    await store.getState().load();
    await store.getState().addFiles([file("notes.txt", "contact dana@acme.example")]);
    await store.getState().sendMessage("summarise");

    const sent = JSON.stringify(requests[0]?.outbound?.messages);
    expect(sent).toContain("[File: notes.txt]");
    expect(sent).not.toContain("dana@acme.example"); // the document is masked like the message
    const message = store.getState().messagesByChat.c1?.find((item) => item.role === "user");
    const linked = store.getState().attachmentsByChat.c1?.[0];
    expect(linked?.messageId).toBe(message?.id);
    // a second message still carries the first message's file
    await store.getState().sendMessage("and again");
    const second = JSON.stringify(requests[1]?.outbound?.messages);
    expect(second).toContain("[File: notes.txt]");
  });

  it("sends an image as an image input", async () => {
    const { api, store, requests } = setup();
    await store.getState().load();
    await api.addAttachment("c1", "p.png", new Uint8Array([1, 2]).buffer);
    api.listAttachments = async () => [
      { id: "a1", chatId: "c1", name: "p.png", kind: "image", size: 2, messageId: null },
    ];
    await store.getState().loadMessages("c1");
    await store.getState().sendMessage("what is this");
    expect(requests[0]?.outbound?.images).toEqual([{ index: 0, mime: "image/png", data: "QUJD" }]);
  });
});

describe("E13_C18 a request over the limit is refused before anything is sent", () => {
  it("shows the reason, keeps the message unsaved and sends nothing", async () => {
    const { api, store, requests } = setup();
    await store.getState().load();
    api.listAttachments = async () => [
      {
        id: "a1",
        chatId: "c1",
        name: "huge.txt",
        kind: "text",
        size: MAX_REQUEST_FILE_BYTES + 1,
        messageId: null,
      },
    ];
    await store.getState().loadMessages("c1");
    await store.getState().sendMessage("go");
    expect(requests).toHaveLength(0);
    expect(store.getState().attachmentErrorsByChat.c1?.[0]).toContain("at most 30 MB");
    expect(store.getState().messagesByChat.c1 ?? []).toHaveLength(0);
  });
});

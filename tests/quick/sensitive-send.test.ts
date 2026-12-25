import { describe, expect, it } from "vitest";
import type { ReplyStreamer } from "../../src/lib/chat-types";
import { VaultRegistry, type VaultStorage } from "../../src/lifecycle/mask-vault";
import { createAppStore } from "../../src/store/app-store";
import { createMemoryChatApi } from "../fakes/memory-chat-api";

const noStorage: VaultStorage = { entries: async () => [], save: async () => undefined };

function setup(options: { maskingEnabled?: boolean; model?: string } = {}) {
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
        model: options.model ?? "gpt-5",
        pinned: false,
      },
    ],
  });
  const store = createAppStore(api, streamer, {
    registry: new VaultRegistry(noStorage),
    maskingEnabled: options.maskingEnabled ?? true,
  });
  const file = (name: string, text: string) => new File([text], name);
  return { api, store, requests, file };
}

const until = async (check: () => boolean) => {
  for (let i = 0; i < 200 && !check(); i += 1) await new Promise((r) => setTimeout(r, 5));
};

describe("E14_C5 a finding stops the send and the dialog lists the kinds and counts", () => {
  it("shows each file with its kinds and counts, and sends the original text after Send (E14_C7)", async () => {
    const { store, requests, file } = setup();
    await store.getState().load();
    await store.getState().addFiles([file("notes.txt", "mail dana@acme.example now")]);
    const sending = store.getState().sendWithReview("summarise");
    await until(() => store.getState().pendingReview?.phase === "decide");

    const review = store.getState().pendingReview;
    expect(review?.files[0]?.name).toBe("notes.txt");
    expect(review?.files[0]?.byKind).toEqual([{ kind: "EMAIL", count: 1 }]);
    expect(requests).toHaveLength(0); // nothing is sent while the dialog waits

    store.getState().answerReview("send");
    expect(await sending).toBe(true);
    expect(JSON.stringify(requests[0]?.outbound?.messages)).toContain("dana@acme.example");
  });
});

describe("E14_C7 Cancel keeps the message and its files in the box", () => {
  it("saves and sends nothing and leaves the file waiting", async () => {
    const { store, requests, file } = setup();
    await store.getState().load();
    await store.getState().addFiles([file("notes.txt", "mail dana@acme.example")]);
    const sending = store.getState().sendWithReview("summarise");
    await until(() => store.getState().pendingReview?.phase === "decide");
    store.getState().answerReview("cancel");

    expect(await sending).toBe(false);
    expect(requests).toHaveLength(0);
    expect(store.getState().messagesByChat.c1 ?? []).toHaveLength(0);
    expect(store.getState().attachmentsByChat.c1?.[0]?.messageId).toBeNull();
  });
});

describe("E14_C8 nothing found means no dialog", () => {
  it("sends the message at once", async () => {
    const { store, requests, file } = setup();
    await store.getState().load();
    await store.getState().addFiles([file("notes.txt", "just plain words")]);
    expect(await store.getState().sendWithReview("summarise")).toBe(true);
    expect(store.getState().pendingReview).toBeNull();
    expect(requests).toHaveLength(1);
  });
});

describe("E14_C6 with masking off nothing is scanned and no dialog appears", () => {
  it("sends a file with an email as it is", async () => {
    const { store, requests, file } = setup({ maskingEnabled: false });
    await store.getState().load();
    await store.getState().addFiles([file("notes.txt", "mail dana@acme.example")]);
    expect(await store.getState().sendWithReview("summarise")).toBe(true);
    expect(store.getState().pendingReview).toBeNull();
    expect(JSON.stringify(requests[0]?.outbound?.messages)).toContain("dana@acme.example");
  });

  it("still scans with the rules alone when no local model is available", async () => {
    const { store, file } = setup();
    await store.getState().load(); // no local model is configured here
    await store.getState().addFiles([file("notes.txt", "host 10.0.0.7")]);
    const sending = store.getState().sendWithReview("go");
    await until(() => store.getState().pendingReview?.phase === "decide");
    expect(store.getState().pendingReview?.files[0]?.byKind).toEqual([{ kind: "IP", count: 1 }]);
    store.getState().answerReview("cancel");
    await sending;
  });
});

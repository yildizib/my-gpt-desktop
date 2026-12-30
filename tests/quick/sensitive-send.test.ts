import { describe, expect, it } from "vitest";
import type { ReplyStreamer } from "../../src/lib/chat-types";
import { VaultRegistry, type VaultStorage } from "../../src/lifecycle/mask-vault";
import { createAppStore } from "../../src/store/app-store";
import { createMemoryChatApi } from "../fakes/memory-chat-api";

const noStorage: VaultStorage = { entries: async () => [], save: async () => undefined };

function setup(
  options: {
    maskingEnabled?: boolean;
    model?: string;
    withLocalModel?: boolean;
    imageText?: string;
  } = {},
) {
  const requests: Parameters<ReplyStreamer["stream"]>[0][] = [];
  let answer = "ok";
  const streamer: ReplyStreamer = {
    async stream(request, _signal, onDelta) {
      requests.push(request);
      onDelta(answer);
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
    localModel: options.withLocalModel
      ? () => ({
          ask: async () => "[]",
          skill: "",
          askAboutImage: async () => options.imageText ?? null,
        })
      : undefined,
  });
  const file = (name: string, text: string) => new File([text], name);
  return { api, store, requests, file, replyWith: (text: string) => (answer = text) };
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
    await until(() => store.getState().reviewByChat.c1?.phase === "decide");

    const review = store.getState().reviewByChat.c1;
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
    await until(() => store.getState().reviewByChat.c1?.phase === "decide");
    store.getState().answerReview("cancel");

    expect(await sending).toBe(false);
    expect(requests).toHaveLength(0);
    expect(store.getState().messagesByChat.c1 ?? []).toHaveLength(0);
    expect(store.getState().attachmentsByChat.c1?.[0]?.messageId).toBeNull();
  });
});

describe("E14_C8 nothing found means no dialog", () => {
  it("sends the message at once when the local model checked the file", async () => {
    const { store, requests, file } = setup({ withLocalModel: true });
    await store.getState().load();
    await store.getState().addFiles([file("notes.txt", "just plain words")]);
    expect(await store.getState().sendWithReview("summarise")).toBe(true);
    expect(store.getState().reviewByChat.c1).toBeUndefined();
    expect(requests).toHaveLength(1);
  });
});

describe("E14_C6 with masking off nothing is scanned and no dialog appears", () => {
  it("sends a file with an email as it is", async () => {
    const { store, requests, file } = setup({ maskingEnabled: false });
    await store.getState().load();
    await store.getState().addFiles([file("notes.txt", "mail dana@acme.example")]);
    expect(await store.getState().sendWithReview("summarise")).toBe(true);
    expect(store.getState().reviewByChat.c1).toBeUndefined();
    expect(JSON.stringify(requests[0]?.outbound?.messages)).toContain("dana@acme.example");
  });

  it("still scans with the rules alone when no local model is available", async () => {
    const { store, file } = setup();
    await store.getState().load(); // no local model is configured here
    await store.getState().addFiles([file("notes.txt", "host 10.0.0.7")]);
    const sending = store.getState().sendWithReview("go");
    await until(() => store.getState().reviewByChat.c1?.phase === "decide");
    expect(store.getState().reviewByChat.c1?.files[0]?.byKind).toEqual([{ kind: "IP", count: 1 }]);
    store.getState().answerReview("cancel");
    await sending;
  });
});

describe("E14_C6 Mask and send is offered only with the local model and only for text", () => {
  it("is not offered without the local model", async () => {
    const { store, file } = setup();
    await store.getState().load();
    await store.getState().addFiles([file("n.txt", "mail dana@acme.example")]);
    const sending = store.getState().sendWithReview("go");
    await until(() => store.getState().reviewByChat.c1?.phase === "decide");
    expect(store.getState().reviewByChat.c1?.canMask).toBe(false);
    store.getState().answerReview("cancel");
    await sending;
  });

  it("is offered with the local model", async () => {
    const { store, file } = setup({ withLocalModel: true });
    await store.getState().load();
    await store.getState().addFiles([file("n.txt", "mail dana@acme.example")]);
    const sending = store.getState().sendWithReview("go");
    await until(() => store.getState().reviewByChat.c1?.phase === "decide");
    expect(store.getState().reviewByChat.c1?.canMask).toBe(true);
    store.getState().answerReview("cancel");
    await sending;
  });
});

describe("E14_C9 Mask and send uses the chat's vault for the message and the file alike", () => {
  it("gives the same value the same placeholder in both", async () => {
    const { store, requests, file } = setup({ withLocalModel: true });
    await store.getState().load();
    await store.getState().addFiles([file("n.txt", "write to dana@acme.example please")]);
    const sending = store.getState().sendWithReview("ask dana@acme.example");
    await until(() => store.getState().reviewByChat.c1?.phase === "decide");
    store.getState().answerReview("mask");
    await sending;
    const content = requests[0]?.outbound?.messages[0]?.content ?? "";
    expect(content.match(/<EMAIL_1>/g)).toHaveLength(2);
    expect(content).not.toContain("<EMAIL_2>");
  });
});

describe("E14_C10 the model gets only the masked text of the file", () => {
  it("never puts the original text of the file into the request", async () => {
    const { store, requests, file } = setup({ withLocalModel: true });
    await store.getState().load();
    await store.getState().addFiles([file("n.txt", "host 10.0.0.7 and dana@acme.example")]);
    const sending = store.getState().sendWithReview("go");
    await until(() => store.getState().reviewByChat.c1?.phase === "decide");
    store.getState().answerReview("mask");
    await sending;
    const sent = JSON.stringify(requests[0]);
    expect(sent).not.toContain("10.0.0.7");
    expect(sent).not.toContain("dana@acme.example");
    expect(sent).toContain("[File: n.txt]");
  });
});

describe("E14_C11 the answer shows the real values again", () => {
  it("restores the placeholders of the file in the answer", async () => {
    const { store, file, replyWith } = setup({ withLocalModel: true });
    await store.getState().load();
    replyWith("Write to <EMAIL_1>.");
    await store.getState().addFiles([file("n.txt", "contact dana@acme.example")]);
    const sending = store.getState().sendWithReview("who?");
    await until(() => store.getState().reviewByChat.c1?.phase === "decide");
    store.getState().answerReview("mask");
    await sending;
    const answer = store.getState().messagesByChat.c1?.find((item) => item.role === "assistant");
    expect(answer?.text).toBe("Write to dana@acme.example.");
  });
});

describe("E14_C13_E14_C14 images are read by the local vision model and checked", () => {
  it("lists a private value read from an image, with the reason it cannot be masked", async () => {
    const { store, file } = setup({ withLocalModel: true, imageText: "call dana@acme.example" });
    await store.getState().load();
    await store.getState().addFiles([file("p.png", "x")]);
    const sending = store.getState().sendWithReview("go");
    await until(() => store.getState().reviewByChat.c1?.phase === "decide");
    const review = store.getState().reviewByChat.c1;
    expect(review?.files[0]?.byKind).toEqual([{ kind: "EMAIL", count: 1 }]);
    expect(review?.files[0]?.note).toContain("cannot be masked");
    expect(review?.canMask).toBe(false);
    store.getState().answerReview("cancel");
    await sending;
  });

  it("says it could not be checked without a vision model", async () => {
    const { store, file } = setup();
    await store.getState().load();
    await store.getState().addFiles([file("p.png", "x")]);
    const sending = store.getState().sendWithReview("go");
    await until(() => store.getState().reviewByChat.c1?.phase === "decide");
    expect(store.getState().reviewByChat.c1?.files[0]?.note).toContain("could not be checked");
    store.getState().answerReview("cancel");
    await sending;
  });

  it("checks only the first images", async () => {
    const { store, file } = setup({ withLocalModel: true, imageText: "nothing" });
    await store.getState().load();
    await store.getState().addFiles(Array.from({ length: 6 }, (_, i) => file(`p${i}.png`, "x")));
    const sending = store.getState().sendWithReview("go");
    await until(() => store.getState().reviewByChat.c1?.phase === "decide");
    const notes = store.getState().reviewByChat.c1?.files.map((item) => item.note ?? "");
    expect(notes?.filter((note) => note.includes("Only the first 5"))).toHaveLength(1);
    store.getState().answerReview("cancel");
    await sending;
  });
});

describe("E14_C15 a scanned PDF is reported as not checked", () => {
  it("shows the note and offers only Cancel and Send", async () => {
    const { store, file } = setup({ withLocalModel: true });
    await store.getState().load();
    await store.getState().addFiles([file("scan.pdf", "x")]);
    const sending = store.getState().sendWithReview("go");
    await until(() => store.getState().reviewByChat.c1?.phase === "decide");
    expect(store.getState().reviewByChat.c1?.files[0]?.note).toContain("could not be checked");
    expect(store.getState().reviewByChat.c1?.canMask).toBe(false);
    store.getState().answerReview("cancel");
    await sending;
  });
});

describe("E14_C5 a value the chat already knows is listed, not masked silently", () => {
  it("opens the dialog for a file that holds a value from an earlier message", async () => {
    const { store, requests, file } = setup();
    await store.getState().load();
    await store.getState().sendMessage("my mail is dana@acme.example");
    const before = requests.length;
    await store.getState().addFiles([file("bill.txt", "Customer dana@acme.example owes 5")]);
    const sending = store.getState().sendWithReview("invoice");
    await until(() => store.getState().reviewByChat.c1?.phase === "decide");
    expect(store.getState().reviewByChat.c1?.files[0]?.byKind).toEqual([
      { kind: "EMAIL", count: 1 },
    ]);
    expect(requests).toHaveLength(before);
    store.getState().answerReview("cancel");
    await sending;
  });
});

describe("E14_C6 without the local model the dialog says only the rules checked", () => {
  it("opens with a note and offers only Cancel and Send, even when the rules found nothing", async () => {
    const { store, requests, file } = setup();
    await store.getState().load();
    await store.getState().addFiles([file("bill.txt", "Invoice for Dana, total 5")]);
    const sending = store.getState().sendWithReview("go");
    await until(() => store.getState().reviewByChat.c1?.phase === "decide");
    const review = store.getState().reviewByChat.c1;
    expect(review?.files[0]?.note).toContain("local model did not check");
    expect(review?.canMask).toBe(false);
    expect(requests).toHaveLength(0);
    store.getState().answerReview("send");
    expect(await sending).toBe(true);
    expect(requests).toHaveLength(1);
  });
});

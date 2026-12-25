import { describe, expect, it } from "vitest";
import { VaultRegistry, type VaultStorage } from "../../src/lifecycle/mask-vault";
import { createAppStore, NO_MODEL } from "../../src/store/app-store";
import { createMemoryChatApi, scriptedStreamer } from "../fakes/memory-chat-api";

const noStorage: VaultStorage = { entries: async () => [], save: async () => undefined };

function setup(models: { id: string; name: string }[]) {
  const api = createMemoryChatApi({ models });
  const sent: unknown[] = [];
  const streamer = scriptedStreamer(["ok"]);
  const store = createAppStore(
    api,
    {
      stream: async (request, signal, onDelta) => {
        sent.push(request);
        await streamer.stream(request, signal, onDelta);
      },
    },
    { registry: new VaultRegistry(noStorage), maskingEnabled: true },
  );
  return { api, store, sent, models };
}

describe("E12_C25 a new chat starts on the first available model or on none", () => {
  it("has no model when none is offered, and the first one when there is one", async () => {
    const none = setup([]);
    await none.store.getState().load();
    expect(none.store.getState().chats[0]?.model).toBe(NO_MODEL);

    const some = setup([{ id: "m1", name: "M1" }]);
    await some.store.getState().load();
    expect(some.store.getState().chats[0]?.model).toBe("m1");
    await some.store.getState().createProject();
    expect(some.store.getState().projects[0]?.defaultModel).toBe("m1");
  });
});

describe("E12_C26 nothing is sent while no model is available", () => {
  it("refuses the message", async () => {
    const { store, sent } = setup([]);
    await store.getState().load();
    await store.getState().sendMessage("hello");
    expect(sent).toHaveLength(0);
    expect(Object.values(store.getState().messagesByChat).flat()).toHaveLength(0);
  });
});

describe("E12_C27 a chat without a model gets the first one when a model appears", () => {
  it("adopts a model after the list is refreshed, and sending works", async () => {
    const { api, store, sent } = setup([]);
    await store.getState().load();
    api.listModels = async () => [{ id: "m1", name: "M1" }];
    await store.getState().refreshModels();
    expect(store.getState().chats[0]?.model).toBe("m1");
    await store.getState().sendMessage("hello");
    expect(sent.length).toBeGreaterThan(0);
  });
});

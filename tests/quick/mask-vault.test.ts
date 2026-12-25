import { describe, expect, it } from "vitest";
import { MaskVault, VaultRegistry, type VaultStorage } from "../../src/lifecycle/mask-vault";

function memoryStorage(): VaultStorage & { rows: Map<string, [string, string][]> } {
  const rows = new Map<string, [string, string][]>();
  return {
    rows,
    async entries(chatId) {
      return [...(rows.get(chatId) ?? [])];
    },
    async save(chatId, token, value) {
      rows.set(chatId, [...(rows.get(chatId) ?? []), [token, value]]);
    },
  };
}

const open = (storage = memoryStorage(), chatId = "c1") => MaskVault.open(chatId, storage);

describe("E03_C7 deterministic placeholders", () => {
  it("gives the same value the same placeholder every time, also after a reopen", async () => {
    const storage = memoryStorage();
    const vault = await open(storage);
    const first = vault.mask("EMAIL", "a@b.example");
    expect(vault.mask("EMAIL", "a@b.example")).toBe(first);
    expect(vault.mask("EMAIL", "c@d.example")).toBe("<EMAIL_2>");
    expect(vault.mask("IP", "10.0.0.1")).toBe("<IP_1>");
    await vault.flush();

    const reopened = await open(storage);
    expect(reopened.mask("EMAIL", "a@b.example")).toBe(first);
    expect(reopened.mask("EMAIL", "e@f.example")).toBe("<EMAIL_3>");
  });

  it("masks every known value in a text, longest value first", async () => {
    const vault = await open();
    vault.mask("HOST", "db.internal");
    vault.mask("HOST", "db.internal.example");
    expect(vault.maskAll("connect to db.internal.example then db.internal")).toBe(
      "connect to <HOST_2> then <HOST_1>",
    );
  });
});

describe("E03_C8 separate vaults per chat", () => {
  it("keeps the same value in two chats apart", async () => {
    const registry = new VaultRegistry(memoryStorage());
    const one = await registry.vaultFor("c1");
    const two = await registry.vaultFor("c2");
    one.mask("EMAIL", "x@y.example");
    one.mask("EMAIL", "a@b.example");

    expect(two.mask("EMAIL", "a@b.example")).toBe("<EMAIL_1>");
    expect(one.unmask("<EMAIL_1>")).toBe("x@y.example");
    expect(two.unmask("<EMAIL_1>")).toBe("a@b.example");
  });
});

describe("E03_C9 unmask", () => {
  it("restores the original text from a masked text", async () => {
    const vault = await open();
    const masked = `mail ${vault.mask("EMAIL", "a@b.example")} from ${vault.mask("IP", "10.0.0.1")}`;
    expect(vault.unmask(masked)).toBe("mail a@b.example from 10.0.0.1");
  });
});

describe("E03_C10 unmaskDeep", () => {
  it("restores values inside nested objects and arrays and leaves other values alone", async () => {
    const vault = await open();
    const host = vault.mask("HOST", "srv1.example");
    const args = { command: `ssh ${host}`, options: [{ host }, 3, true, null], count: 2 };

    expect(vault.unmaskDeep(args)).toEqual({
      command: "ssh srv1.example",
      options: [{ host: "srv1.example" }, 3, true, null],
      count: 2,
    });
    expect(args.command).toBe(`ssh ${host}`);
  });
});

describe("E03_C11 unknown placeholders", () => {
  it("leaves a placeholder the vault does not know unchanged", async () => {
    const vault = await open();
    const known = vault.mask("EMAIL", "a@b.example");
    expect(vault.unmask(`${known} and <EMAIL_9> and <not a token>`)).toBe(
      "a@b.example and <EMAIL_9> and <not a token>",
    );
  });
});

describe("E03_C12 forgetting a chat", () => {
  it("drops the cached vault so a deleted chat starts clean", async () => {
    const storage = memoryStorage();
    const registry = new VaultRegistry(storage);
    const vault = await registry.vaultFor("c1");
    vault.mask("EMAIL", "a@b.example");
    await vault.flush();

    registry.forget("c1");
    storage.rows.delete("c1"); // the database removes the rows with the chat (Rust test E03_C12)

    const fresh = await registry.vaultFor("c1");
    expect(fresh).not.toBe(vault);
    expect(fresh.unmask("<EMAIL_1>")).toBe("<EMAIL_1>");
  });
});

describe("E09_C20 E09_C21 E09_C22 censored words", () => {
  it("E09_C20 sends a censored word as *** everywhere and the same word the same way", async () => {
    const vault = await open();
    expect(vault.mask("CENSOR", "badword")).toBe("***");
    expect(vault.mask("CENSOR", "badword")).toBe("***");
    expect(vault.maskAll("a badword and another badword")).toBe("a *** and another ***");
  });

  it("E09_C21 never restores a censored word", async () => {
    const vault = await open();
    vault.mask("CENSOR", "badword");
    expect(vault.unmask("you said *** and <CENSOR_1>")).toBe("you said *** and <CENSOR_1>");
  });

  it("E09_C22 keeps a censored word censored after a reopen", async () => {
    const storage = memoryStorage();
    const vault = await open(storage);
    vault.mask("CENSOR", "badword");
    await vault.flush();

    const reopened = await open(storage);
    expect(reopened.maskAll("a badword")).toBe("a ***");
    expect(reopened.unmask("<CENSOR_1>")).toBe("<CENSOR_1>");
  });
});

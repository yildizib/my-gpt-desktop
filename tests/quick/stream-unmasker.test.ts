import { describe, expect, it } from "vitest";
import { MaskVault, type VaultStorage } from "../../src/lifecycle/mask-vault";
import { StreamUnmasker } from "../../src/lifecycle/stream-unmasker";

const noStorage: VaultStorage = { entries: async () => [], save: async () => undefined };

async function vaultWithEmail() {
  const vault = await MaskVault.open("c1", noStorage);
  vault.mask("EMAIL", "a@b.example");
  vault.mask("IP", "10.0.0.1");
  return vault;
}

function run(unmasker: StreamUnmasker, chunks: string[]): string {
  return chunks.map((chunk) => unmasker.push(chunk)).join("") + unmasker.end();
}

describe("E03_C13 a placeholder split across two chunks", () => {
  it("is restored", async () => {
    const unmasker = new StreamUnmasker(await vaultWithEmail());
    expect(run(unmasker, ["write to <EMA", "IL_1> today"])).toBe("write to a@b.example today");
  });
});

describe("E03_C14 a placeholder split across many chunks", () => {
  it("is restored, even one character at a time", async () => {
    const unmasker = new StreamUnmasker(await vaultWithEmail());
    const text = "mail <EMAIL_1> and <IP_1>.";
    expect(run(unmasker, [...text])).toBe("mail a@b.example and 10.0.0.1.");
  });
});

describe("E03_C15 text without placeholders", () => {
  it("passes through at once, holding back only a possible partial prefix", async () => {
    const unmasker = new StreamUnmasker(await vaultWithEmail());
    expect(unmasker.push("plain text, 1 < 2 and more")).toBe("plain text, 1 < 2 and more");
    expect(unmasker.push("see <EM")).toBe("see ");
    expect(unmasker.push("AIL_1>!")).toBe("a@b.example!");
  });
});

describe("E03_C16 the end of the stream", () => {
  it("flushes a partial that never completed, unchanged", async () => {
    const unmasker = new StreamUnmasker(await vaultWithEmail());
    expect(unmasker.push("cut off <EMAIL_")).toBe("cut off ");
    expect(unmasker.end()).toBe("<EMAIL_");
  });
});

describe("E03_C17 random chunk splits", () => {
  it("give the same output as unmasking the whole text at once", async () => {
    const vault = await vaultWithEmail();
    const pieces = ["<EMAIL_1>", "<IP_1>", "<EMAIL_7>", "<", "<IP_", "hello ", "a < b", " ", ">"];
    let seed = 12345;
    const random = (limit: number) => {
      seed = (seed * 1103515245 + 12345) % 2 ** 31;
      return seed % limit;
    };

    for (let round = 0; round < 300; round++) {
      const text = Array.from({ length: 1 + random(12) }, () => pieces[random(pieces.length)]).join(
        "",
      );
      const chunks: string[] = [];
      for (let position = 0; position < text.length; ) {
        const size = 1 + random(6);
        chunks.push(text.slice(position, position + size));
        position += size;
      }
      expect(run(new StreamUnmasker(vault), chunks), `text: ${text}`).toBe(vault.unmask(text));
    }
  });
});

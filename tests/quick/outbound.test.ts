import { describe, expect, it } from "vitest";
import { HookPipeline } from "../../src/lifecycle/hook-pipeline";
import { MaskVault, type VaultStorage } from "../../src/lifecycle/mask-vault";
import { splitMasked, tokensIn } from "../../src/lifecycle/masked-text";
import { buildOutbound, OutboundBlockedError } from "../../src/lifecycle/outbound";

const noStorage: VaultStorage = { entries: async () => [], save: async () => undefined };
const history: { role: "user" | "assistant"; text: string }[] = [
  { role: "user", text: "mail dana@acme.example about 10.2.3.4" },
  { role: "assistant", text: "Sure, I will write to dana@acme.example." },
  { role: "user", text: "and check db1.corp" },
];

describe("E03_C19 the outbound payload contains none of the masked values", () => {
  it("masks the whole history, every time", async () => {
    const vault = await MaskVault.open("c1", noStorage);
    const messages = await buildOutbound({ history, vault, maskingEnabled: true });
    const sent = JSON.stringify(messages);

    for (const real of ["dana@acme.example", "10.2.3.4", "db1.corp"]) {
      expect(sent).not.toContain(real);
    }
    expect(messages.map((message) => message.content)).toEqual([
      "mail <EMAIL_1> about <IP_1>",
      "Sure, I will write to <EMAIL_1>.",
      "and check <HOST_1>",
    ]);
    // the next request masks the same values with the same placeholders
    expect(await buildOutbound({ history, vault, maskingEnabled: true })).toEqual(messages);
  });

  it("sends the messages as typed when masking is off", async () => {
    const vault = await MaskVault.open("c1", noStorage);
    const messages = await buildOutbound({ history, vault, maskingEnabled: false });
    expect(messages[0]?.content).toBe("mail dana@acme.example about 10.2.3.4");
  });

  it("refuses the request when a gate denies it", async () => {
    const vault = await MaskVault.open("c1", noStorage);
    const pipeline = new HookPipeline();
    pipeline.register({
      kind: "gate",
      id: "audit",
      stage: "request:before",
      check: () => ({ allow: false, reason: "not today" }),
    });
    await expect(
      buildOutbound({ history, vault, maskingEnabled: true, pipeline }),
    ).rejects.toBeInstanceOf(OutboundBlockedError);
  });
});

describe("E03_C20 finding masked values in a message", () => {
  it("splits the text around the values and counts each placeholder once", async () => {
    const vault = await MaskVault.open("c1", noStorage);
    await buildOutbound({ history, vault, maskingEnabled: true });
    const text = "ip 10.2.3.4 and 10.2.3.4, mail dana@acme.example";

    expect(splitMasked(text, vault.entries()).filter((part) => part.token)).toHaveLength(3);
    expect(tokensIn(text, vault.entries()).map(([token]) => token)).toEqual([
      "<IP_1>",
      "<EMAIL_1>",
    ]);
  });
});

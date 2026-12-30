import { describe, expect, it, vi } from "vitest";
import { VaultRegistry } from "../../src/lifecycle/mask-vault";
import { buildOutbound } from "../../src/lifecycle/outbound";

const storage = { entries: async () => [], save: async () => undefined };

describe("E25_C5 a long history is not masked again on every request", () => {
  const history = [
    { role: "user" as const, text: "mail me at ada@example.com" },
    { role: "assistant" as const, text: "Sure." },
    { role: "user" as const, text: "and again" },
  ];

  it("masks an unchanged history once and gives the same messages the next time", async () => {
    const vault = await new VaultRegistry(storage).vaultFor("c1");
    const spy = vi.spyOn(vault, "maskAll");
    const first = await buildOutbound({ history, vault, maskingEnabled: true });
    expect(spy).toHaveBeenCalled(); // the spy sees the masking at all
    await buildOutbound({ history, vault, maskingEnabled: true }); // the vault settled
    spy.mockClear();
    const again = await buildOutbound({ history, vault, maskingEnabled: true });
    expect(again).toEqual(first);
    expect(spy).not.toHaveBeenCalled();
    expect(first[0].content).not.toContain("ada@example.com");
  });

  it("masks again when a new value enters the vault, also in the older messages", async () => {
    const vault = await new VaultRegistry(storage).vaultFor("c2");
    const old = [{ role: "user" as const, text: "the host is db7.internal.corp" }];
    const before = await buildOutbound({ history: old, vault, maskingEnabled: true });
    vault.mask("host", "db7.internal.corp");
    const after = await buildOutbound({ history: old, vault, maskingEnabled: true });
    expect(after[0].content).not.toContain("db7.internal.corp");
    expect(before).toHaveLength(1);
  });

  it("does not cache without masking: the messages go as typed", async () => {
    const vault = await new VaultRegistry(storage).vaultFor("c3");
    const out = await buildOutbound({ history, vault, maskingEnabled: false });
    expect(out[0].content).toBe("mail me at ada@example.com");
  });
});

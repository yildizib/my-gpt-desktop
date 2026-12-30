import { describe, expect, it } from "vitest";
import { MaskVault, type VaultStorage } from "../../src/lifecycle/mask-vault";
import {
  applyRules,
  DEFAULT_RULES,
  loadRules,
  type MaskingRule,
  ruleProblems,
  saveRules,
  validateRule,
} from "../../src/lifecycle/masking-rules";
import { buildOutbound } from "../../src/lifecycle/outbound";
import { runToolLoop } from "../../src/lifecycle/tool-loop";

const noStorage: VaultStorage = { entries: async () => [], save: async () => undefined };
const newVault = () => MaskVault.open("c1", noStorage);
const custom = (patch: Partial<MaskingRule> = {}): MaskingRule => ({
  id: "project",
  name: "Project",
  kind: "PROJECT",
  pattern: "Mavi Kartal",
  enabled: true,
  ...patch,
});
function memoryStorage(initial?: string) {
  const values = new Map<string, string>(initial === undefined ? [] : [["maskingRules", initial]]);
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  };
}

describe("E09_C1 the default rules behave as the fixed patterns did", () => {
  it("masks emails, IPs and internal hosts with the same placeholders", async () => {
    const vault = await newVault();
    const text = "mail dana@acme.example, ip 10.2.3.4 and 10.2.3.4, host db1.corp, www.example.com";
    expect(applyRules(text, DEFAULT_RULES, vault)).toBe(
      "mail <EMAIL_1>, ip <IP_1> and <IP_1>, host <HOST_1>, <HOST_2>",
    );
  });

  it("takes an email whole even when it ends in an internal domain", async () => {
    const vault = await newVault();
    expect(applyRules("a@b.corp", DEFAULT_RULES, vault)).toBe("<EMAIL_1>");
  });
});

describe("E09_C2 saving and loading the rules", () => {
  it("restores what was saved and uses the defaults when nothing usable is saved", () => {
    const storage = memoryStorage();
    expect(loadRules(storage)).toEqual(DEFAULT_RULES);
    saveRules([custom()], storage);
    expect(loadRules(storage)).toEqual([custom()]);
    for (const damaged of ["{no", "42", '{"a":1}']) {
      expect(loadRules(memoryStorage(damaged))).toEqual(DEFAULT_RULES);
    }
  });

  it("keeps a list the user emptied empty, and drops entries of the wrong shape", () => {
    expect(loadRules(memoryStorage("[]"))).toEqual([]);
    const storage = memoryStorage();
    saveRules([custom(), { id: 1 }, null] as MaskingRule[], storage);
    expect(loadRules(storage)).toEqual([custom()]);
  });
});

describe("E09_C3 switched-off and custom rules", () => {
  it("does not apply a switched-off rule", async () => {
    const vault = await newVault();
    const rules = DEFAULT_RULES.map((rule) =>
      rule.id === "ip" ? { ...rule, enabled: false } : rule,
    );
    expect(applyRules("10.2.3.4 a@b.example", rules, await vault)).toBe("10.2.3.4 <EMAIL_1>");
  });

  it("masks a custom rule's matches with its own kind, ignoring case", async () => {
    const vault = await newVault();
    expect(applyRules("work on mavi kartal today", [custom()], vault)).toBe(
      "work on <PROJECT_1> today",
    );
  });
});

describe("E09_C4 unusable patterns", () => {
  it.each([
    ["not valid", custom({ pattern: "(" })],
    ["empty", custom({ pattern: "" })],
    ["matching empty text", custom({ pattern: "a*" })],
    ["too long", custom({ pattern: "a".repeat(501) })],
  ])("refuses a pattern that is %s, with a reason", (_name, rule) => {
    expect(validateRule(rule)).toEqual(expect.any(String));
  });

  it("accepts a good pattern", () => {
    expect(validateRule(custom())).toBeNull();
  });

  it("skips a stored rule that cannot be used and still masks with the others", async () => {
    const vault = await newVault();
    const rules = [custom({ pattern: "(" }), ...DEFAULT_RULES];
    expect(applyRules("a@b.example", rules, vault)).toBe("<EMAIL_1>");
  });
});

describe("E09_C5 the placeholder kind", () => {
  it.each(["project", "1ABC", "AB-C", "", "A".repeat(21)])("refuses %j", (kind) => {
    expect(validateRule(custom({ kind }))).toEqual(expect.any(String));
  });
  it.each(["PROJECT", "A1", "X"])("accepts %j", (kind) => {
    expect(validateRule(custom({ kind }))).toBeNull();
  });
});

describe("E09_C6 rules leave placeholders alone and share the vault", () => {
  it("does not re-mask a placeholder and reuses a value's placeholder across rules", async () => {
    const vault = await newVault();
    const wide = custom({ id: "all", name: "Everything", kind: "ANY", pattern: "<[A-Z_0-9]+>" });
    const text = "mail a@b.example";
    const once = applyRules(text, [...DEFAULT_RULES, wide], vault);
    expect(once).toContain("<EMAIL_1>");
    expect(once).not.toContain("<ANY_");
    expect(once.match(/<EMAIL_1>/g)).toHaveLength(1);

    const sameValue = custom({ id: "x", name: "Same", kind: "OTHER", pattern: "10\\.2\\.3\\.4" });
    expect(applyRules("10.2.3.4", [...DEFAULT_RULES, sameValue], vault)).toBe("<IP_1>");
  });
});

describe("E09_C7 the rules are used for outbound messages and tool results", () => {
  it("masks the outbound request with the given rules", async () => {
    const vault = await newVault();
    const messages = await buildOutbound({
      history: [{ role: "user", text: "ship Mavi Kartal to a@b.example" }],
      vault,
      maskingEnabled: true,
      rules: [custom()],
    });
    expect(messages[0]?.content).toBe("ship <PROJECT_1> to a@b.example");
  });

  it("masks a tool result with the given rules", async () => {
    const vault = await newVault();
    vault.mask("PROJECT", "Mavi Kartal");
    const seen: string[] = [];
    let round = 0;
    await runToolLoop([{ role: "user", content: "go" }], {
      vault,
      maxIterations: 3,
      rules: [custom()],
      approve: async () => true,
      runTool: async () => "status of Mavi Kartal: ok",
      callModel: async (messages) => {
        seen.push(messages.map((message) => message.content).join("|"));
        round += 1;
        return round === 1
          ? { text: "", toolCalls: [{ id: "t", name: "status", arguments: {} }] }
          : { text: "done", toolCalls: [] };
      },
    });
    expect(seen[1]).toContain("status of <PROJECT_1>: ok");
  });
});

describe("E20_C17 the problems of a rule by field", () => {
  it("E20_C17 names every field that is not valid and nothing for a good rule", () => {
    expect(ruleProblems(custom())).toEqual({});
    const problems = ruleProblems(custom({ name: " ", kind: "project", pattern: "(" }));
    expect(problems.name).toBe("Give the rule a name.");
    expect(problems.kind).toContain("capital letters");
    expect(problems.pattern).toContain("not a valid expression");
  });
});

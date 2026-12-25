import { describe, expect, it } from "vitest";
import { addLocalFindings, parseFindings } from "../../src/lifecycle/local-masker";
import { MaskVault, type VaultStorage } from "../../src/lifecycle/mask-vault";
import { buildOutbound } from "../../src/lifecycle/outbound";

const noStorage: VaultStorage = { entries: async () => [], save: async () => undefined };
const history = [
  {
    role: "user" as const,
    text: "Mail dana@acme.example, ask Dana Reyes for the vpn password hunter2",
  },
];
const answer = JSON.stringify([
  { text: "Dana Reyes", kind: "name" },
  { text: "hunter2", kind: "SECRET" },
]);

async function newVault() {
  return MaskVault.open("c1", noStorage);
}

describe("E08_C11 values the local model finds are masked and restored", () => {
  it("masks them next to what the code filter finds, with the same placeholders", async () => {
    const vault = await newVault();
    const messages = await buildOutbound({
      history,
      vault,
      maskingEnabled: true,
      localModel: { ask: async () => answer, skill: "" },
    });

    expect(messages[0]?.content).toBe(
      "Mail <EMAIL_1>, ask <NAME_1> for the vpn password <SECRET_1>",
    );
    expect(vault.unmask(messages[0]?.content ?? "")).toBe(history[0]?.text);
    expect(vault.entries().map(([token]) => token)).toEqual([
      "<EMAIL_1>",
      "<NAME_1>",
      "<SECRET_1>",
    ]);
  });

  it("keeps earlier values masked on later turns without asking the model again", async () => {
    const vault = await newVault();
    let asked = 0;
    const localModel = {
      ask: async () => {
        asked += 1;
        return asked === 1 ? answer : "[]";
      },
      skill: "",
    };
    await buildOutbound({ history, vault, maskingEnabled: true, localModel });
    const later = [
      ...history,
      { role: "assistant" as const, text: "Dana Reyes will be told." },
      { role: "user" as const, text: "thanks" },
    ];
    const messages = await buildOutbound({
      history: later,
      vault,
      maskingEnabled: true,
      localModel,
    });

    expect(asked).toBe(2);
    expect(messages[1]?.content).toBe("<NAME_1> will be told.");
  });
});

describe("E08_C12 the code filter always runs first and is never undone", () => {
  it("keeps what the code filter masked even when the model names it differently", async () => {
    const vault = await newVault();
    const messages = await buildOutbound({
      history,
      vault,
      maskingEnabled: true,
      localModel: {
        ask: async () => JSON.stringify([{ text: "dana@acme.example", kind: "NAME" }]),
        skill: "",
      },
    });
    expect(messages[0]?.content).toContain("<EMAIL_1>");
    expect(messages[0]?.content).not.toContain("<NAME_1>");
  });
});

describe("E08_C13 a missing or failing local model is not an error", () => {
  const codeOnly = "Mail <EMAIL_1>, ask Dana Reyes for the vpn password hunter2";

  for (const [name, ask] of [
    ["no answer", async () => null],
    [
      "a failure",
      async () => {
        throw new Error("connection refused");
      },
    ],
    ["a slow answer", () => new Promise<string | null>(() => undefined)],
  ] as const) {
    it(`falls back to the code filter on ${name}`, async () => {
      const vault = await newVault();
      const messages = await buildOutbound({
        history,
        vault,
        maskingEnabled: true,
        localModel: { ask, skill: "", timeoutMs: 50 },
      });
      expect(messages[0]?.content).toBe(codeOnly);
    });
  }
});

describe("E08_C14 unusable answers are ignored", () => {
  const message = "call Dana Reyes today";

  it("reads a list inside prose or a code fence", () => {
    const fenced = 'Here you go:\n```json\n[{"text":"Dana Reyes","kind":"NAME"}]\n```';
    expect(parseFindings(fenced, message)).toEqual([{ text: "Dana Reyes", kind: "NAME" }]);
  });

  it("drops pieces that are not in the message, are too short or are placeholders", () => {
    const found = parseFindings(
      JSON.stringify([
        { text: "Bob", kind: "NAME" },
        { text: "D", kind: "NAME" },
        { text: "<NAME_1>", kind: "NAME" },
        { text: 42 },
        null,
      ]),
      "call <NAME_1> and D",
    );
    expect(found).toEqual([]);
  });

  it("gives an unknown kind the kind OTHER and ignores text that is not a list", () => {
    expect(parseFindings('[{"text":"Dana Reyes","kind":"wizard"}]', message)).toEqual([
      { text: "Dana Reyes", kind: "OTHER" },
    ]);
    for (const bad of ["", "no list here", "[not json", '{"text":"Dana Reyes"}']) {
      expect(parseFindings(bad, message)).toEqual([]);
    }
  });

  it("adds nothing to the vault for an unreadable answer", async () => {
    const vault = await newVault();
    expect(
      await addLocalFindings(vault, message, { ask: async () => "I cannot help", skill: "" }),
    ).toBe(0);
    expect(vault.entries()).toEqual([]);
  });
});

describe("E08_C16 masking off never calls the local model", () => {
  it("sends the message as typed and does not ask", async () => {
    const vault = await newVault();
    let asked = 0;
    const messages = await buildOutbound({
      history,
      vault,
      maskingEnabled: false,
      localModel: {
        ask: async () => {
          asked += 1;
          return answer;
        },
        skill: "",
      },
    });
    expect(asked).toBe(0);
    expect(messages[0]?.content).toBe(history[0]?.text);
  });
});

describe("E09_C23 the outbound view of a censored word", () => {
  it("lets the local model report CENSOR and shows *** for it", async () => {
    const { parseFindings } = await import("../../src/lifecycle/local-masker");
    const { maskText } = await import("../../src/lifecycle/masked-text");
    expect(parseFindings('[{"text":"badword","kind":"censor"}]', "a badword")).toEqual([
      { text: "badword", kind: "CENSOR" },
    ]);
    expect(maskText("a badword", [["<CENSOR_1>", "badword"]])).toBe("a ***");
  });
});

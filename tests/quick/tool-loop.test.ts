import { describe, expect, it, vi } from "vitest";
import { MaskVault, type VaultStorage } from "../../src/lifecycle/mask-vault";
import {
  type LoopMessage,
  type ModelTurn,
  runToolLoop,
  ToolLoopLimitError,
} from "../../src/lifecycle/tool-loop";

const noStorage: VaultStorage = { entries: async () => [], save: async () => undefined };
const start: LoopMessage[] = [{ role: "user", content: "check <HOST_1>" }];

async function setup(turns: ModelTurn[], approve = true) {
  const vault = await MaskVault.open("c1", noStorage);
  vault.mask("HOST", "db1.corp"); // <HOST_1>
  const seen: LoopMessage[][] = [];
  let index = 0;
  const runTool = vi.fn(
    async (_name: string, _args: unknown) => "uptime 3 days on db1.corp (10.0.0.9)",
  );
  const approveCall = vi.fn(async () => approve);
  const options = {
    vault,
    maxIterations: 5,
    approve: approveCall,
    runTool,
    callModel: async (messages: LoopMessage[]) => {
      seen.push(messages.map((message) => ({ ...message })));
      return turns[Math.min(index++, turns.length - 1)] as ModelTurn;
    },
  };
  return { options, seen, runTool, approveCall };
}

const lastOf = (messages?: LoopMessage[]) => messages?.[messages.length - 1];

const call = (id = "t1") => ({ id, name: "ssh", arguments: { host: "<HOST_1>", cmd: "uptime" } });

describe("E03_C25 arguments are unmasked only after approval", () => {
  it("asks with the masked arguments and runs with the real ones", async () => {
    const { options, runTool, approveCall } = await setup([
      { text: "", toolCalls: [call()] },
      { text: "done", toolCalls: [] },
    ]);

    await runToolLoop(start, options);

    expect(approveCall).toHaveBeenCalledWith(call());
    expect(runTool).toHaveBeenCalledWith("ssh", { host: "db1.corp", cmd: "uptime" });
  });
});

describe("E03_C26 a denied call", () => {
  it("is never run and the model is told it was denied", async () => {
    const { options, runTool, seen } = await setup(
      [
        { text: "", toolCalls: [call()] },
        { text: "ok, not running it", toolCalls: [] },
      ],
      false,
    );

    const result = await runToolLoop(start, options);

    expect(runTool).not.toHaveBeenCalled();
    expect(lastOf(seen[1])).toMatchObject({ role: "tool", toolCallId: "t1" });
    expect(lastOf(seen[1])?.content).toContain("denied");
    expect(result.text).toBe("ok, not running it");
  });
});

describe("E03_C27 results are masked again", () => {
  it("never shows the model a real value from a tool result", async () => {
    const { options, seen } = await setup([
      { text: "", toolCalls: [call()] },
      { text: "done", toolCalls: [] },
    ]);

    await runToolLoop(start, options);

    const toolMessage = lastOf(seen[1]);
    expect(toolMessage?.content).toBe("uptime 3 days on <HOST_1> (<IP_1>)");
    expect(JSON.stringify(seen)).not.toContain("db1.corp");
    expect(JSON.stringify(seen)).not.toContain("10.0.0.9");
  });

  it("reports a failing tool to the model instead of crashing the loop", async () => {
    const { options, seen, runTool } = await setup([
      { text: "", toolCalls: [call()] },
      { text: "done", toolCalls: [] },
    ]);
    runTool.mockRejectedValueOnce(new Error("connection refused"));

    await runToolLoop(start, options);

    expect(lastOf(seen[1])?.content).toBe("The tool failed: connection refused");
  });
});

describe("E03_C28 the loop continues until the model answers", () => {
  it("makes as many rounds as the model needs and returns the final text", async () => {
    const { options, seen } = await setup([
      { text: "", toolCalls: [call("a")] },
      { text: "", toolCalls: [call("b")] },
      { text: "all done", toolCalls: [] },
    ]);

    const result = await runToolLoop(start, options);

    expect(seen).toHaveLength(3);
    expect(result.text).toBe("all done");
    expect(result.messages.filter((message) => message.role === "tool")).toHaveLength(2);
  });
});

describe("E03_C29 the iteration limit", () => {
  it("stops with an error when the model never stops calling tools", async () => {
    const { options, seen } = await setup([{ text: "", toolCalls: [call()] }]);
    options.maxIterations = 3;

    await expect(runToolLoop(start, options)).rejects.toBeInstanceOf(ToolLoopLimitError);
    expect(seen).toHaveLength(3);
  });
});

describe("E18_C8 web tools get the arguments as the model wrote them", () => {
  it.each(["web_fetch", "web_search"])(
    "%s runs with placeholders and its result is masked",
    async (name) => {
      const webCall = { id: "w1", name, arguments: { query: "who runs <HOST_1>" } };
      const { options, seen, runTool } = await setup([
        { text: "", toolCalls: [webCall] },
        { text: "done", toolCalls: [] },
      ]);
      await runToolLoop(start, options);
      expect(runTool).toHaveBeenCalledWith(name, { query: "who runs <HOST_1>" });
      const toolMessage = lastOf(seen[1]);
      expect(toolMessage?.content).toContain("<HOST_1>");
      expect(toolMessage?.content).not.toContain("db1.corp");
    },
  );

  it("other tools still run with the real values", async () => {
    const { options, runTool } = await setup([
      { text: "", toolCalls: [call()] },
      { text: "done", toolCalls: [] },
    ]);
    await runToolLoop(start, options);
    expect(runTool).toHaveBeenCalledWith("ssh", { host: "db1.corp", cmd: "uptime" });
  });
});

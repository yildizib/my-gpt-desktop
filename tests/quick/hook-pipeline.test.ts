import { describe, expect, it, vi } from "vitest";
import {
  type GateDecision,
  HookBlockedError,
  HookPipeline,
  sendThroughGate,
} from "../../src/lifecycle/hook-pipeline";

function quietPipeline() {
  const logger = { error: vi.fn() };
  return { pipeline: new HookPipeline(logger), logger };
}

const append = (id: string, text: string, priority?: number) => ({
  kind: "transform" as const,
  id,
  stage: "input:transform",
  priority,
  run: (value: string) => `${value}${text}`,
});

describe("E03_C1 ordering", () => {
  it("runs the hooks of a stage in priority order, registration order on a tie", async () => {
    const { pipeline } = quietPipeline();
    pipeline.register(append("late", "C", 200));
    pipeline.register(append("first-tie", "B", 100));
    pipeline.register(append("early", "A", 1));
    pipeline.register(append("second-tie", "b", 100));
    pipeline.register({ ...append("other-stage", "X"), stage: "context:build" });

    expect(await pipeline.runTransform("input:transform", "")).toBe("ABbC");
  });
});

describe("E03_C2 transform chaining", () => {
  it("passes the output of one transform hook to the next", async () => {
    const { pipeline } = quietPipeline();
    pipeline.register({
      kind: "transform",
      id: "mask",
      stage: "input:transform",
      priority: 1,
      run: (text: string) => text.replace("a@b.example", "<EMAIL_1>"),
    });
    pipeline.register({
      kind: "transform",
      id: "upper",
      stage: "input:transform",
      priority: 2,
      run: (text: string) => text.toUpperCase(),
    });
    expect(await pipeline.runTransform("input:transform", "mail a@b.example")).toBe(
      "MAIL <EMAIL_1>",
    );
  });
});

describe("E03_C3 gates", () => {
  const deny = (reason: string): GateDecision => ({ allow: false, reason });

  it("stops the turn when a gate denies, and nothing is sent", async () => {
    const { pipeline } = quietPipeline();
    pipeline.register({
      kind: "gate",
      id: "audit",
      stage: "request:before",
      check: () => deny("contains a secret"),
    });
    const send = vi.fn(async () => "answer");

    const outcome = await sendThroughGate(pipeline, { text: "hi" }, send);

    expect(outcome).toEqual({ sent: false, reason: "contains a secret", hookId: "audit" });
    expect(send).not.toHaveBeenCalled();
  });

  it("sends when every gate allows", async () => {
    const { pipeline } = quietPipeline();
    pipeline.register({
      kind: "gate",
      id: "ok",
      stage: "request:before",
      check: () => ({ allow: true }),
    });
    const send = vi.fn(async () => "answer");

    const outcome = await sendThroughGate(pipeline, { text: "hi" }, send);

    expect(outcome).toEqual({ sent: true, result: "answer" });
    expect(send).toHaveBeenCalledOnce();
  });
});

describe("E03_C4 critical hooks fail closed", () => {
  it("blocks the request when a critical gate throws", async () => {
    const { pipeline } = quietPipeline();
    pipeline.register({
      kind: "gate",
      id: "masker-check",
      stage: "request:before",
      critical: true,
      check: () => {
        throw new Error("boom");
      },
    });
    const send = vi.fn(async () => "answer");

    await expect(sendThroughGate(pipeline, {}, send)).rejects.toBeInstanceOf(HookBlockedError);
    expect(send).not.toHaveBeenCalled();
  });

  it("blocks when a critical transform times out", async () => {
    const { pipeline } = quietPipeline();
    pipeline.register({
      kind: "transform",
      id: "slow-masker",
      stage: "input:transform",
      critical: true,
      timeoutMs: 20,
      run: () => new Promise<string>(() => undefined),
    });
    await expect(pipeline.runTransform("input:transform", "text")).rejects.toThrow(
      /slow-masker.*blocked/,
    );
  });
});

describe("E03_C5 non-critical hooks are skipped", () => {
  it("logs the error and keeps going with the previous data", async () => {
    const { pipeline, logger } = quietPipeline();
    pipeline.register(append("a", "A", 1));
    pipeline.register({
      kind: "transform",
      id: "broken",
      stage: "input:transform",
      priority: 2,
      run: () => {
        throw new Error("boom");
      },
    });
    pipeline.register(append("c", "C", 3));

    expect(await pipeline.runTransform("input:transform", "")).toBe("AC");
    expect(logger.error).toHaveBeenCalledOnce();
    expect(logger.error.mock.calls[0]?.[0]).toContain("broken");
  });
});

describe("E03_C6 observers are read-only", () => {
  it("cannot change the data, and a failing observer does not stop the others", async () => {
    const { pipeline, logger } = quietPipeline();
    const original = { text: "hello", parts: ["a"] };
    const seen: string[] = [];
    pipeline.register({
      kind: "observe",
      id: "tamper",
      stage: "response:complete",
      observe: (data: typeof original) => {
        data.text = "changed";
      },
    });
    pipeline.register({
      kind: "observe",
      id: "watcher",
      stage: "response:complete",
      observe: (data: typeof original) => void seen.push(data.text),
    });

    await pipeline.runObserve("response:complete", original);

    expect(original).toEqual({ text: "hello", parts: ["a"] });
    expect(seen).toEqual(["hello"]);
    expect(logger.error).toHaveBeenCalledOnce();
  });
});

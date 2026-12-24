import { describe, expect, it } from "vitest";
import { checkAttachments, createAttachmentGate } from "../../src/lifecycle/attachment-gate";
import { HookPipeline } from "../../src/lifecycle/hook-pipeline";

const photo = { name: "screen.png", mimeType: "image/png" };
const notes = { name: "notes.txt", mimeType: "text/plain" };

describe("E03_C30 a warning before sending an image", () => {
  it("warns about an image while masking is on, and names the file", () => {
    const verdict = checkAttachments({ attachments: [notes, photo], maskingEnabled: true }, "warn");
    expect(verdict.kind).toBe("warn");
    expect(verdict.kind === "warn" && verdict.message).toContain("screen.png");
    expect(verdict.kind === "warn" && verdict.message).toContain("cannot be masked");
  });

  it("does not mention files that are not images", () => {
    expect(checkAttachments({ attachments: [notes], maskingEnabled: true }, "warn")).toEqual({
      kind: "ok",
    });
  });
});

describe("E03_C31 the block policy", () => {
  it("denies the message at the attachment gate, so it is not sent", async () => {
    const pipeline = new HookPipeline();
    pipeline.register(createAttachmentGate("block"));

    const outcome = await pipeline.runGate("attachment:transform", {
      attachments: [photo],
      maskingEnabled: true,
    });

    expect(outcome).toMatchObject({ allowed: false, hookId: "attachment-gate" });
  });

  it("lets a warned image through under the warn policy", async () => {
    const pipeline = new HookPipeline();
    pipeline.register(createAttachmentGate("warn"));
    const outcome = await pipeline.runGate("attachment:transform", {
      attachments: [photo],
      maskingEnabled: true,
    });
    expect(outcome).toEqual({ allowed: true });
  });
});

describe("E03_C32 masking off", () => {
  it("passes attachments without a warning under both policies", () => {
    for (const policy of ["warn", "block"] as const) {
      expect(checkAttachments({ attachments: [photo], maskingEnabled: false }, policy)).toEqual({
        kind: "ok",
      });
    }
  });
});

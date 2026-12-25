import { describe, expect, it } from "vitest";
import { formatSize } from "../../src/features/chat/attachment-size";

describe("E13_C1 the size on a chip", () => {
  it("is short and readable", () => {
    expect(formatSize(11)).toBe("11 B");
    expect(formatSize(3500)).toBe("3.4 KB");
    expect(formatSize(120 * 1024)).toBe("120 KB");
    expect(formatSize(12 * 1024 * 1024)).toBe("12 MB");
  });
});

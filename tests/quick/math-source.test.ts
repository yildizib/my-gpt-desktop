import { describe, expect, it } from "vitest";
import { prepareMath } from "../../src/features/chat/rich/math-source";

describe("E10_C11 dollar signs that are not formulas", () => {
  it("leaves real formulas alone", () => {
    expect(prepareMath("so $x^2$ and $a+b$ here")).toBe("so $x^2$ and $a+b$ here");
    expect(prepareMath("$$\nx\n$$")).toBe("$$\nx\n$$");
  });

  it("escapes prices and other lone dollar signs", () => {
    expect(prepareMath("it costs $5 and $6 today")).toBe("it costs \\$5 and \\$6 today");
    expect(prepareMath("pay $ 5 now")).toBe("pay \\$ 5 now");
    expect(prepareMath("only one $ here")).toBe("only one \\$ here");
  });

  it("turns LaTeX bracket forms into dollar math", () => {
    expect(prepareMath("see \\(x+1\\) now")).toBe("see $x+1$ now");
    expect(prepareMath("\\[x=1\\]")).toBe("$$x=1$$");
  });

  it("does not touch code", () => {
    expect(prepareMath("run `echo $5 $6` or\n```sh\necho $5 $6\n```")).toBe(
      "run `echo $5 $6` or\n```sh\necho $5 $6\n```",
    );
  });
});

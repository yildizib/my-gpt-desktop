import { expect, test } from "@playwright/test";
import { chat, installTauriMock, message } from "./tauri-mock";

test.setTimeout(120_000);

/** One part of a long answer: a paragraph with inline formulas, and every fourth a block formula. */
const part = (index: number) =>
  `Paragraph ${index}: the function $\\Lambda(n)$ and $\\zeta(s)$ with ${"words ".repeat(20)}\n\n` +
  (index % 4 === 0
    ? "$$\n-\\frac{\\zeta'(s)}{\\zeta(s)} = \\sum_{n=1}^{\\infty} \\frac{\\Lambda(n)}{n^s}\n$$\n\n"
    : "");

test("E27_C15 a long answer with formulas streams without freezing the screen", async ({
  page,
}) => {
  await installTauriMock(page, {
    chats: [chat("c1", "Math")],
    messages: [message(1, "c1", "user", "explain")],
    streamChunks: Array.from({ length: 400 }, (_, index) => part(index)),
    streamDelayMs: 10,
  });
  await page.goto("/");
  await page.evaluate(() => {
    const state = { last: performance.now(), gaps: [] as number[], stop: false };
    (window as unknown as Record<string, unknown>).__frames = state;
    const tick = (now: number) => {
      state.gaps.push(now - state.last);
      state.last = now;
      if (!state.stop) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.getByPlaceholder(/Message/).fill("go on");
  await page.keyboard.press("Enter");
  await expect(page.locator(".cursor")).toBeAttached();
  await expect(page.locator(".cursor")).toHaveCount(0, { timeout: 100_000 });

  const worst = await page.evaluate(() => {
    const state = (window as unknown as Record<string, { gaps: number[]; stop: boolean }>).__frames;
    state.stop = true;
    // the last third is where the answer is longest: there the cost of each delta shows
    const tail = state.gaps.slice(-Math.floor(state.gaps.length / 3));
    return Math.max(...tail);
  });
  console.log(`E27 longest frame gap ${Math.round(worst)} ms`);
  expect(worst, "longest frame gap in the last third, ms").toBeLessThan(100);
});

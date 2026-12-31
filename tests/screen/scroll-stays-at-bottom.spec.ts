import { expect, type Page, test } from "@playwright/test";
import { bigChatMessages } from "../fixtures/big-chat";
import { chat, installTauriMock, type MockMessage } from "./tauri-mock";

// E27-C14 (T08): the owner saw a chat jump back to its top after it was scrolled to the end.
// It was not reproduced, and the owner no longer sees it after the T09 fix; these tests keep the
// view at the bottom in the cases that were tried.

const pageReads = (page: Page) =>
  page.evaluate(() => (window as never as { __pageReads: unknown[] }).__pageReads.length);

/** How far the view is from the end of the list, in pixels. */
const fromBottom = (page: Page) =>
  page
    .locator(".messages")
    .evaluate((element) => element.scrollHeight - element.clientHeight - element.scrollTop);

/** Watches the view for `ms` and returns the largest distance from the end it reached. */
async function largestDistance(page: Page, ms: number) {
  let largest = 0;
  for (let waited = 0; waited < ms; waited += 100) {
    await page.waitForTimeout(100);
    largest = Math.max(largest, await fromBottom(page));
  }
  return largest;
}

/**
 * Watches a growing list for `ms`. Returns how many checks in a row the view was away from the
 * end at most (a part just added is followed on the next frame, so one check can catch it), and
 * the lowest share of the list above the view (a jump to the top makes it near 0).
 */
async function followWhileGrowing(page: Page, ms: number) {
  let run = 0;
  let longestRun = 0;
  let lowestShare = 1;
  for (let waited = 0; waited < ms; waited += 50) {
    await page.waitForTimeout(50);
    const view = await page.locator(".messages").evaluate((element) => ({
      away: element.scrollHeight - element.clientHeight - element.scrollTop,
      share: element.scrollTop / element.scrollHeight,
    }));
    run = view.away < 4 ? 0 : run + 1;
    longestRun = Math.max(longestRun, run);
    lowestShare = Math.min(lowestShare, view.share);
  }
  return { longestRun, lowestShare };
}

/** Scrolls up with the wheel until `reads` pages were read. */
async function wheelUp(page: Page, reads: number) {
  await page.locator(".messages").hover();
  for (let round = 0; round < 600 && (await pageReads(page)) < reads; round++) {
    await page.mouse.wheel(0, -1500);
    await page.waitForTimeout(30);
  }
  await page.waitForTimeout(500);
}

async function wheelToEnd(page: Page) {
  await page.locator(".messages").hover();
  for (let round = 0; round < 40; round++) {
    await page.mouse.wheel(0, 100_000);
    await page.waitForTimeout(30);
  }
}

async function dragToEnd(page: Page) {
  // the scrollbar thumb moved to the end: the list's scroll position is set at once
  await page.locator(".messages").evaluate((element) => {
    element.scrollTop = element.scrollHeight;
  });
}

for (const [how, toEnd] of [
  ["the wheel", wheelToEnd],
  ["the scrollbar", dragToEnd],
] as const) {
  test(`E27_C14 back at the end by ${how}, with older pages loaded, the view stays at the bottom`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await installTauriMock(page, {
      chats: [chat("c1", "Big chat")],
      // tall messages now and then, and page reads that take a while, as over IPC
      messages: bigChatMessages("c1", 2000, 7, 8000),
      streamChunks: ["the answer"],
      pageDelayMs: 120,
    });
    await page.goto("/");
    await expect(page.getByText("Message 1999:")).toBeAttached();

    await wheelUp(page, 4);
    expect(await pageReads(page)).toBeGreaterThanOrEqual(4);
    expect(await fromBottom(page)).toBeGreaterThan(2000);

    await toEnd(page);
    await expect.poll(() => fromBottom(page)).toBeLessThan(4);
    expect(await largestDistance(page, 2000)).toBeLessThan(4);
    await expect(page.getByText("Message 1999:")).toBeInViewport();
  });
}

const rich = (index: number) =>
  `Diagram ${index}\n\n\`\`\`mermaid\ngraph TD\n  A${index}-->B${index}\n\`\`\`\n\nand math\n\n$$\n\\frac{a_${index}}{b} = c\n$$\n\nend ${index}`;

test("E27_C14 scrolled up and back to the end while an answer streams, the view stays at the bottom", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const messages: MockMessage[] = Array.from({ length: 120 }, (_, index) => ({
    id: index + 1,
    chatId: "c1",
    role: index % 2 ? "assistant" : "user",
    text: index % 2 ? rich(index) : `Question ${index}`,
  }));
  await installTauriMock(page, {
    chats: [chat("c1", "Rich")],
    messages,
    streamChunks: Array.from(
      { length: 40 },
      (_, index) =>
        `part ${index} ${"word ".repeat(30)}\n\n${index % 10 === 5 ? `${rich(900 + index)}\n\n` : ""}`,
    ),
    streamDelayMs: 100,
  });
  await page.goto("/");
  await expect(page.getByText("end 119")).toBeAttached();

  await page.getByPlaceholder(/Message/).fill("go");
  await page.keyboard.press("Enter");
  await expect(page.locator(".cursor")).toHaveCount(1);

  await page.locator(".messages").hover();
  for (let round = 0; round < 10; round++) {
    await page.mouse.wheel(0, -600);
    await page.waitForTimeout(30);
  }
  // the user has left the end
  expect(await fromBottom(page)).toBeGreaterThan(400);

  await wheelToEnd(page);
  await expect.poll(() => fromBottom(page)).toBeLessThan(4);
  // the answer still grows: the view follows each new part and never goes towards the top
  const view = await followWhileGrowing(page, 3000);
  expect(view.longestRun).toBeLessThanOrEqual(1);
  expect(view.lowestShare).toBeGreaterThan(0.5);
  await expect(page.locator(".cursor")).toHaveCount(0, { timeout: 15_000 });
  await page.waitForTimeout(500);
  expect(await fromBottom(page)).toBeLessThan(4);
});

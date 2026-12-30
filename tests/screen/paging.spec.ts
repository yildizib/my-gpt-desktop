import { expect, type Page, test } from "@playwright/test";
import { bigChatMessages } from "../fixtures/big-chat";
import { chat, installTauriMock } from "./tauri-mock";

type PageRead = { chatId: string; beforeId: number | null; limit: number };

/** Opens a chat of `count` short messages ("Message 0" … `Message ${count - 1}`). */
async function openChat(page: Page, count: number) {
  await installTauriMock(page, {
    chats: [chat("c1", "Big chat")],
    // no message is big: the fixture's big ones come only every `count + 1` messages
    messages: bigChatMessages("c1", count, count + 1),
    streamChunks: ["the answer"],
  });
  await page.goto("/");
  await expect(page.getByText(`Message ${count - 1}:`)).toBeVisible();
}

const pageReads = (page: Page) =>
  page.evaluate(() => (window as never as { __pageReads: PageRead[] }).__pageReads);

/** Scrolls up with the mouse wheel until the list is near its top or `reads` pages were read. */
async function wheelUp(page: Page, reads: number, step = 1500) {
  await page.locator(".messages").hover();
  for (let round = 0; round < 400 && (await pageReads(page)).length < reads; round++) {
    await page.mouse.wheel(0, -step);
    await page.waitForTimeout(30);
  }
}

test("E26_C11 opening a big chat reads only its last page", async ({ page }) => {
  await openChat(page, 2000);
  expect(await pageReads(page)).toEqual([{ chatId: "c1", beforeId: null, limit: 50 }]);
  expect(
    await page.evaluate(() => (window as never as { __fullReads: () => number }).__fullReads()),
  ).toBe(0);
});

test("E26_C12 the top loads older pages without a jump; the bottom cuts a long window", async ({
  page,
}) => {
  await openChat(page, 2000);
  const scroller = page.locator(".messages");
  // small steps, as a reading user scrolls: none is still under way when the page arrives
  await wheelUp(page, 2, 200);
  // the page before the window (ids 1901–1950) is read
  await expect.poll(async () => (await pageReads(page)).length).toBe(2);
  expect((await pageReads(page))[1]?.beforeId).toBe(1951);
  // the list kept its place: the added page is above the view, not in it
  await page.waitForTimeout(200);
  expect(await scroller.evaluate((element) => element.scrollTop)).toBeGreaterThan(2000);
  await expect(page.getByText("Message 1949:")).not.toBeInViewport();
  expect((await pageReads(page)).length).toBe(2);

  // reading on until the window passes 300 messages (50 + 6 pages = 350)
  await wheelUp(page, 7);
  expect((await pageReads(page)).length).toBeGreaterThanOrEqual(7);
  // with the wheel still, nothing more is read: the list's own scroll events ask for no page
  const settled = (await pageReads(page)).length;
  await page.waitForTimeout(600);
  expect((await pageReads(page)).length).toBe(settled);

  // back at the bottom by the user's own scroll: the window is cut to its last page
  for (let round = 0; round < 40; round++) {
    await page.mouse.wheel(0, 100_000);
    await page.waitForTimeout(30);
    const left = await scroller.evaluate(
      (element) => element.scrollHeight - element.scrollTop - element.clientHeight,
    );
    if (left < 5) break;
  }
  await expect(page.getByText("Message 1999:")).toBeVisible();
  // after the cut the first loaded message is "Message 1950" again (id 1951)
  const before = (await pageReads(page)).length;
  await wheelUp(page, before + 1);
  await expect.poll(async () => (await pageReads(page)).length).toBeGreaterThan(before);
  expect((await pageReads(page))[before]?.beforeId).toBe(1951);
});

test("E26_C13 a message sent with one page loaded takes the whole chat to the model", async ({
  page,
}) => {
  await openChat(page, 120);
  await page.getByPlaceholder(/Message/).fill("and now?");
  await page.keyboard.press("Enter");
  await expect(page.getByText("the answer")).toBeVisible();
  const sent = JSON.stringify(
    await page.evaluate(() => (window as never as { __sentRequests: unknown[] }).__sentRequests),
  );
  expect(sent).toContain("Message 0:");
  expect(sent).toContain("Message 119:");
  expect(sent).toContain("and now?");
});

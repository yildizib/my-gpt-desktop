import { mkdirSync, writeFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { bigChatMessages } from "../fixtures/big-chat";
import { chat, installTauriMock } from "./tauri-mock";

const CHUNKS = Array.from({ length: 40 }, (_, index) => `streamed line ${index}\n\n`);

async function openBigChat(page: Page) {
  await installTauriMock(page, {
    chats: [chat("c1", "Big chat")],
    messages: bigChatMessages("c1"),
    streamChunks: CHUNKS,
    streamDelayMs: 20,
  });
  const started = Date.now();
  await page.goto("/");
  await expect(page.locator(".messages")).toBeVisible();
  await expect(page.getByText("Message 1999")).toBeVisible({ timeout: 30_000 });
  return Date.now() - started;
}

/** Longest gap between two animation frames while the callback runs: the longest freeze. */
async function longestFreezeDuring(page: Page, action: () => Promise<void>) {
  await page.evaluate(() => {
    const state = { last: performance.now(), worst: 0, stop: false };
    (window as unknown as Record<string, unknown>).__frames = state;
    const tick = (now: number) => {
      state.worst = Math.max(state.worst, now - state.last);
      state.last = now;
      if (!state.stop) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await action();
  const gaps = await page.evaluate(() => {
    const state = (
      window as unknown as Record<string, { worst: number; stop: boolean; send: number }>
    ).__frames;
    state.stop = true;
    return { send: state.send, stream: state.worst };
  });
  console.log(`E25 gaps ${JSON.stringify(gaps)}`);
  return Math.max(gaps.send, gaps.stream);
}

/** Sends a message; returns how long the first streamed text took to show. */
async function streamOneAnswer(page: Page) {
  await page.getByPlaceholder(/Message/).fill("go on");
  const sent = Date.now();
  await page.keyboard.press("Enter");
  await expect(page.getByText("streamed line 0")).toBeVisible({ timeout: 30_000 });
  const firstText = Date.now() - sent;
  // the gap seen until now belongs to sending; the rest is the streaming itself
  await page.evaluate(() => {
    const state = (window as unknown as Record<string, { worst: number; send: number }>).__frames;
    state.send = state.worst;
    state.worst = 0;
  });
  await expect(page.getByText("streamed line 39")).toBeVisible({ timeout: 30_000 });
  return firstText;
}

test("E25_C2 the open and stream times of the big chat are measured and recorded", async ({
  page,
}) => {
  const opened = await openBigChat(page);
  let firstText = 0;
  const freeze = await longestFreezeDuring(page, async () => {
    firstText = await streamOneAnswer(page);
  });
  const numbers = {
    messages: 2000,
    openMs: opened,
    sendToFirstTextMs: firstText,
    longestFreezeWhileStreamingMs: Math.round(freeze),
  };
  console.log(`E25 measurements ${JSON.stringify(numbers)}`);
  if (process.env.E25_RECORD) {
    mkdirSync("docs/logs", { recursive: true });
    writeFileSync("docs/logs/e25-big-chat.json", `${JSON.stringify(numbers, null, 2)}\n`);
  }
  expect(opened).toBeGreaterThan(0);
});

test("E25_C3 E25_C7 the big chat opens in under 1 s and does not freeze while streaming", async ({
  page,
}) => {
  const opened = await openBigChat(page);
  expect(opened, "open time in ms").toBeLessThan(1000);
  const freeze = await longestFreezeDuring(page, async () => {
    await streamOneAnswer(page);
  });
  expect(freeze, "longest frame gap in ms").toBeLessThan(100);
});

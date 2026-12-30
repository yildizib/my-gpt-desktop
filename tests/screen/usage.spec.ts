import { expect, test } from "@playwright/test";
import { chat, installTauriMock, message } from "./tauri-mock";

async function sendOne(page: import("@playwright/test").Page) {
  const box = page.getByPlaceholder(/Message/);
  await box.fill("hello");
  await box.press("Enter");
  await expect(page.getByText("the answer")).toBeVisible();
}

test("E27_C5 the strip shows the last answer's sent and received tokens and the ⓘ icon", async ({
  page,
}) => {
  await installTauriMock(page, {
    chats: [chat("c1", "Chat")],
    streamChunks: ["the answer"],
    streamUsage: { input: 12_345, output: 678 },
  });
  await page.goto("/");
  const strip = page.locator(".strip");
  // before any report only the icon is there
  await expect(strip.getByRole("button", { name: "Context and token use" })).toBeVisible();
  await expect(strip.locator(".usage-last")).toHaveCount(0);

  await sendOne(page);
  await expect(strip.locator(".usage-last")).toHaveText("↑ 12k ↓ 678");
});

test("E27_C5 a chat without a report shows only the icon", async ({ page }) => {
  await installTauriMock(page, {
    chats: [chat("c1", "Chat")],
    streamChunks: ["the answer"],
  });
  await page.goto("/");
  await sendOne(page);
  const strip = page.locator(".strip");
  await expect(strip.getByRole("button", { name: "Context and token use" })).toBeVisible();
  await expect(strip.locator(".usage-last")).toHaveCount(0);
});

test("E27_C6 the ⓘ panel shows the fill, threshold, next request, segments, totals and model", async ({
  page,
}) => {
  await installTauriMock(page, {
    chats: [chat("c1", "Chat")],
    messages: [message(1, "c1", "user", "earlier question"), message(2, "c1", "assistant", "ok")],
    streamChunks: ["the answer"],
    streamUsage: { input: 40_000, output: 2_000 },
  });
  await page.goto("/");
  await expect(page.getByText("earlier question")).toBeVisible();

  // no report yet: the fill is an estimate
  await page.getByRole("button", { name: "Context and token use" }).click();
  const panel = page.getByRole("dialog", { name: "Context and token use" });
  await expect(panel).toBeVisible();
  await expect(panel.locator(".usage-row").first()).toContainText("(estimated)");
  await expect(panel).toContainText("Compacts at 80%");
  await expect(panel).toContainText("Next request");
  await expect(panel).toContainText("No summary yet");
  await expect(panel).toContainText("OpenAI");
  await expect(panel).toContainText("GPT-5");
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();

  await sendOne(page);
  await page.getByRole("button", { name: "Context and token use" }).click();
  await expect(panel.locator(".usage-row").first()).toContainText("42k / 400k · 11%");
  await expect(panel.locator(".usage-row").first()).not.toContainText("(estimated)");
  await expect(panel).toContainText("Answers↑ 40k sent · ↓ 2k received");
  await expect(panel).toContainText("Compactions↑ 0 sent · ↓ 0 received");

  // a click outside closes it
  await page.locator(".messages").click({ position: { x: 10, y: 10 } });
  await expect(panel).toBeHidden();
});

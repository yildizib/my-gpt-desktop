import { expect, test } from "@playwright/test";
import { chat, installTauriMock, message } from "./tauri-mock";

const LONG = `START ${"word ".repeat(6000)} END-OF-ANSWER`;

test.beforeEach(async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await installTauriMock(page, {
    chats: [chat("c1", "Long")],
    messages: [message(1, "c1", "user", "write a lot"), message(2, "c1", "assistant", LONG)],
  });
  await page.goto("/");
});

test("E25_C6 a very long answer is clipped and Show all reveals the rest", async ({ page }) => {
  await expect(page.getByText("START")).toBeVisible();
  await expect(page.getByText("END-OF-ANSWER")).toHaveCount(0);
  await page.getByRole("button", { name: /Show all/ }).click();
  await expect(page.getByText("END-OF-ANSWER")).toBeVisible();
  await expect(page.getByRole("button", { name: /Show all/ })).toHaveCount(0);
});

test("E25_C6 copy gives the whole answer while it is clipped", async ({ page }) => {
  await expect(page.getByRole("button", { name: /Show all/ })).toBeVisible();
  await page.getByRole("button", { name: /copy/ }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toBe(LONG);
});

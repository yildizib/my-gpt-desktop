import { expect, test } from "@playwright/test";
import { chat, installTauriMock } from "./tauri-mock";

test("E12_C20 the first answer renames a new chat in the sidebar", async ({ page }) => {
  await installTauriMock(page, {
    chats: [chat("c1", "New chat")],
    streamChunks: ["Sure, here is a plan."],
    titleReply: "Trip plan",
  });
  await page.goto("/");
  await page.getByPlaceholder(/Message/).fill("plan a trip");
  await page.keyboard.press("Enter");
  await expect(page.locator("nav").getByText("Trip plan")).toBeVisible();
});

test("E12_C21 a title typed by the user is not replaced by the answer", async ({ page }) => {
  await installTauriMock(page, {
    chats: [chat("c1", "Mine")],
    streamChunks: ["Sure."],
    titleReply: "Other",
  });
  await page.goto("/");
  await page.getByPlaceholder(/Message/).fill("hello");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Sure.")).toBeVisible();
  await expect(page.locator("nav").getByText("Other")).toHaveCount(0);
});

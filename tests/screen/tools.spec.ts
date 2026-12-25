import { expect, test } from "@playwright/test";
import { chat, installTauriMock } from "./tauri-mock";

async function send(page: import("@playwright/test").Page, text: string) {
  await page.getByPlaceholder(/Message/).fill(text);
  await page.keyboard.press("Enter");
}

const runs = (page: import("@playwright/test").Page) =>
  page.evaluate(() => (window as never as { __toolRuns: unknown[] }).__toolRuns.length);

test.beforeEach(async ({ page }) => {
  await installTauriMock(page, {
    chats: [chat("c1", "First chat")],
    toolCall: { name: "echo", arguments: '{"to":"<EMAIL_1>"}' },
    streamChunks: ["All done."],
    streamDelayMs: 5,
  });
  await page.goto("/");
});

test("E06_C4 the dialog shows the masked and the real call and nothing runs before Allow", async ({
  page,
}) => {
  await send(page, "mail dana@acme.example");

  const dialog = page.getByRole("dialog", { name: "Run this tool?" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId("tool-masked-arguments")).toContainText("<EMAIL_1>");
  await expect(dialog.getByTestId("tool-real-arguments")).toContainText("dana@acme.example");
  expect(await runs(page)).toBe(0);

  await dialog.getByRole("button", { name: "Allow" }).click();
  await expect(page.locator(".msg.assistant .txt")).toContainText("All done.");
  expect(await runs(page)).toBe(1);
});

test("E06_C5 Deny tells the model and the answer goes on without running the tool", async ({
  page,
}) => {
  await send(page, "mail dana@acme.example");

  await page.getByRole("button", { name: "Deny" }).click();

  await expect(page.locator(".msg.assistant .txt")).toContainText("All done.");
  expect(await runs(page)).toBe(0);
});

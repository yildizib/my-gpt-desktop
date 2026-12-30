import { expect, type Page, test } from "@playwright/test";
import { chat, installTauriMock, type MockOptions } from "./tauri-mock";

const start = async (page: Page, options: MockOptions) => {
  await installTauriMock(page, {
    chats: [chat("a", "Alpha"), chat("b", "Beta")],
    ...options,
  });
  await page.goto("/");
};
const open = (page: Page, title: string) =>
  page.locator(".chat-item .main-btn", { hasText: title }).click();
const row = (page: Page, title: string) => page.locator(".chat-item", { hasText: title });
async function send(page: Page, text: string) {
  await page.getByLabel("Message", { exact: true }).fill(text);
  await page.keyboard.press("Enter");
}
const stop = (page: Page) => page.getByRole("button", { name: "Stop" });

const slow = { streamChunks: Array.from({ length: 40 }, (_, i) => `w${i} `), streamDelayMs: 60 };

test("E21_C11 another chat offers Send while one is answered, and both answers arrive", async ({
  page,
}) => {
  await start(page, slow);
  await open(page, "Alpha");
  await send(page, "to alpha");
  await expect(stop(page)).toBeVisible();

  await open(page, "Beta");
  await expect(stop(page)).toHaveCount(0);
  await send(page, "to beta");
  await expect(stop(page)).toBeVisible();

  await expect(page.locator(".msg.assistant .txt")).toContainText("w39");
  await open(page, "Alpha");
  await expect(page.locator(".msg.user")).toContainText("to alpha");
  await expect(page.locator(".msg.assistant .txt")).toContainText("w0 w1");
  await expect(page.locator(".msg.assistant .txt")).toContainText("w39");
});

test("E21_C12 Stop ends the open chat only", async ({ page }) => {
  await start(page, slow);
  await open(page, "Alpha");
  await send(page, "to alpha");
  await open(page, "Beta");
  await send(page, "to beta");
  await expect(page.locator(".msg.assistant .txt")).toContainText("w1");
  await stop(page).click();
  await expect(row(page, "Beta").getByRole("img", { name: "Being answered" })).toHaveCount(0);
  await expect(row(page, "Alpha").getByRole("img", { name: "Being answered" })).toBeVisible();
  await open(page, "Alpha");
  await expect(page.locator(".msg.assistant .txt")).toContainText("w39");
});

test("E21_C12 the error of a chat in the background names the chat and can be dismissed", async ({
  page,
}) => {
  await start(page, { ...slow, failFor: { chatId: "a", reason: "Limit reached.", afterMs: 300 } });
  await open(page, "Alpha");
  await send(page, "to alpha");
  await open(page, "Beta");
  await send(page, "to beta");
  const error = page.locator(".error-bar");
  await expect(error).toContainText("Alpha: Limit reached.");
  await expect(page.locator(".msg.assistant .txt")).toContainText("w39");
  await expect(error).toBeVisible();
  await error.getByRole("button", { name: "Dismiss" }).click();
  await expect(error).toHaveCount(0);
});

test("E21_C13 E21_C15 approvals wait in line, name their chat, and the sidebar marks them", async ({
  page,
}) => {
  await start(page, {
    toolCall: { name: "echo", arguments: "{}" },
    toolDelayMs: 400,
    streamChunks: ["done"],
  });
  await open(page, "Alpha");
  await send(page, "one");
  await open(page, "Beta");
  await send(page, "two");

  const dialog = page.getByRole("dialog", { name: "Run this tool?" });
  await expect(dialog.getByTestId("tool-chat")).toContainText("Chat: Alpha · 1 more waiting");
  for (const title of ["Alpha", "Beta"]) {
    await expect(
      row(page, title).getByRole("img", { name: "Waits for your approval" }),
    ).toBeVisible();
  }

  // a double click allows the call that was seen, not the next one
  await dialog.getByRole("button", { name: "Allow" }).dblclick();
  await expect(dialog.getByTestId("tool-chat")).toHaveText("Chat: Beta");
  await expect(row(page, "Alpha").getByRole("img")).toHaveCount(0);
  const runs = () =>
    page.evaluate(() => (window as never as { __toolRuns: unknown[] }).__toolRuns.length);
  expect(await runs()).toBe(1);

  await dialog.getByRole("button", { name: "Deny" }).click();
  await expect(page.locator(".msg.assistant .txt")).toContainText("done");
  expect(await runs()).toBe(1);
});

test("E21_C14 what is typed in a chat is still there after a look at another one", async ({
  page,
}) => {
  await start(page, {});
  await open(page, "Alpha");
  await page.getByLabel("Message", { exact: true }).fill("half a thought");
  await open(page, "Beta");
  await expect(page.getByLabel("Message", { exact: true })).toHaveValue("");
  await open(page, "Alpha");
  await expect(page.getByLabel("Message", { exact: true })).toHaveValue("half a thought");
});

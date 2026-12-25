import { expect, test } from "@playwright/test";
import { chat, installTauriMock } from "./tauri-mock";

test("E18_C8 a web search is approved first and goes out with placeholders, not real values", async ({
  page,
}) => {
  await installTauriMock(page, {
    chats: [chat("c1", "First chat")],
    toolCall: { name: "web_search", arguments: '{"query":"company of <EMAIL_1>"}' },
    streamChunks: ["Found it."],
    streamDelayMs: 5,
  });
  await page.goto("/");
  await page.getByPlaceholder(/Message/).fill("who is dana@acme.example");
  await page.keyboard.press("Enter");

  const dialog = page.getByRole("dialog", { name: "Run this tool?" });
  await expect(dialog).toContainText("web_search");
  await expect(dialog).toContainText("What will be sent to the web (placeholders stay)");
  await expect(dialog.getByTestId("tool-real-arguments")).toContainText("<EMAIL_1>");
  await expect(dialog.getByTestId("tool-real-arguments")).not.toContainText("dana@acme.example");
  const runs = () => page.evaluate(() => (window as never as { __toolRuns: unknown[] }).__toolRuns);
  expect(await runs()).toHaveLength(0);

  await dialog.getByRole("button", { name: "Allow" }).click();
  await expect(page.locator(".msg.assistant .txt")).toContainText("Found it.");
  const sent = JSON.stringify(await runs());
  expect(sent).toContain("<EMAIL_1>");
  expect(sent).not.toContain("dana@acme.example");
});

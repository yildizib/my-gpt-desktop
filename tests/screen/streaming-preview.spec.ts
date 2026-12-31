import { expect, type Page, test } from "@playwright/test";
import { chat, installTauriMock, message } from "./tauri-mock";

const answer = (page: Page) => page.locator(".msg.assistant .txt").last();

test.setTimeout(30000);

test("E27_C13 a block whose fence has closed is previewed while the answer still streams", async ({
  page,
}) => {
  await installTauriMock(page, {
    chats: [chat("c1", "Math")],
    messages: [message(1, "c1", "user", "math")],
    streamChunks: [
      "First:\n\n```math\n\\frac{a}{b} = c\n```\n\nSecond:\n\n```math\n\\sqrt{",
      "x",
      ...Array.from({ length: 20 }, () => " "),
      "}\n```\n\ndone",
    ],
    streamDelayMs: 400,
  });
  await page.goto("/");
  await page.getByPlaceholder(/Message/).fill("show both");
  await page.keyboard.press("Enter");

  const blocks = answer(page).getByTestId("block");
  const first = blocks.first();
  await expect(blocks).toHaveCount(2);
  // the 23 parts take about 9 s: the checks below run well before the end
  // the answer is still arriving: the closed block is drawn, the open one is code only
  await expect(page.getByRole("button", { name: "Stop" })).toBeVisible();
  await expect(first).toHaveAttribute("data-mode", "preview", { timeout: 3000 });
  await expect(first.getByTestId("math")).toBeVisible();
  await expect(blocks.nth(1)).toHaveAttribute("data-mode", "code");
  await expect(blocks.nth(1).getByRole("button", { name: "Preview" })).toBeDisabled();
  // and the finished block can be switched while it streams
  await first.getByRole("button", { name: "Code", exact: true }).click();
  await expect(first).toHaveAttribute("data-mode", "code");
  await expect(first).toContainText("\\frac{a}{b} = c");
  await first.getByRole("button", { name: "Preview" }).click();
  await expect(first.getByTestId("math")).toBeVisible();
  await expect(page.getByRole("button", { name: "Stop" })).toBeVisible();

  // when the answer is done both are drawn
  await expect(answer(page)).toContainText("done", { timeout: 15000 });
  await expect(blocks.nth(1)).toHaveAttribute("data-mode", "preview");
});

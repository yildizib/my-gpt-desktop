import { expect, type Page, test } from "@playwright/test";
import { chat, installTauriMock, message } from "./tauri-mock";

const filler = (chars: number) => "lorem ipsum ".repeat(Math.ceil(chars / 12));
const history = Array.from({ length: 10 }, (_, index) =>
  message(index + 1, "c1", index % 2 === 0 ? "user" : "assistant", filler(60)),
);

async function open(page: Page, extra: Record<string, unknown> = {}) {
  await installTauriMock(page, {
    chats: [{ ...chat("c1", "Long"), model: "claude-sonnet-4" }],
    messages: history,
    titleReply: "The summary of it.",
    ...extra,
  });
  await page.goto("/");
}

const summaryRequests = (page: Page) =>
  page.evaluate(
    () => (window as never as { __titleRequests: { content: string }[][] }).__titleRequests,
  );

test("E27_C7 the + menu holds Attach files and Compact, and Compact compacts at once", async ({
  page,
}) => {
  await open(page);
  await expect(page.getByRole("button", { name: "Attach files" })).toHaveCount(0);
  await page.getByRole("button", { name: "More actions" }).click();
  const menu = page.getByRole("menu", { name: "More actions" });
  await expect(menu.getByRole("menuitem", { name: "Attach files" })).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: /Compact/ })).toBeEnabled();

  const chooser = page.waitForEvent("filechooser");
  await menu.getByRole("menuitem", { name: "Attach files" }).click();
  await chooser;
  await expect(menu).toBeHidden();

  await page.getByRole("button", { name: "More actions" }).click();
  await menu.getByRole("menuitem", { name: /Compact/ }).click();
  await expect(page.getByRole("status")).toHaveText(/Earlier messages summarized/);
  expect(
    await page.evaluate(() => (window as never as { __sentRequests: unknown[] }).__sentRequests),
  ).toHaveLength(0);
});

test("E27_C7 Compact is disabled with the reason while an answer streams", async ({ page }) => {
  await open(page, { streamChunks: ["a", "b", "c"], streamDelayMs: 2_000 });
  const box = page.getByPlaceholder(/Message/);
  await box.fill("hello");
  await box.press("Enter");
  await expect(page.getByRole("button", { name: "■ Stop" })).toBeVisible();
  await page.getByRole("button", { name: "More actions" }).click();
  const compact = page.getByRole("menuitem", { name: /Compact/ });
  await expect(compact).toBeDisabled();
  await expect(compact).toContainText("Wait until the answer is done");
  // Esc closes the menu
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toBeHidden();
});

test("E27_C7 Compact is disabled with the reason when no model is available", async ({ page }) => {
  await installTauriMock(page, { chats: [{ ...chat("c1", "Chat"), model: "" }], noModels: true });
  await page.goto("/");
  await page.getByRole("button", { name: "More actions" }).click();
  const compact = page.getByRole("menuitem", { name: /Compact/ });
  await expect(compact).toBeDisabled();
  await expect(compact).toContainText("No model available");
  // a click outside closes the menu
  await page.locator(".messages").click({ position: { x: 10, y: 10 } });
  await expect(page.getByRole("menu")).toBeHidden();
});

test("E27_C8 '/' opens the command list; Enter picks /compact and its text still passes", async ({
  page,
}) => {
  await open(page);
  const box = page.getByPlaceholder(/Message/);
  await box.fill("/");
  const list = page.getByRole("listbox", { name: "Commands" });
  await expect(list.getByRole("option", { name: /\/compact/ })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await box.press("ArrowDown");
  await box.press("Enter");
  await expect(box).toHaveValue("/compact ");
  await expect(list).toBeHidden();

  await box.pressSequentially("keep the decisions");
  await box.press("Enter");
  await expect(box).toHaveValue("");
  await expect(page.getByRole("status")).toHaveText(/Earlier messages summarized/);
  const requests = await summaryRequests(page);
  expect(JSON.stringify(requests)).toContain("keep the decisions");
});

test("E27_C8 Tab completes the command and Esc closes the list", async ({ page }) => {
  await open(page);
  const box = page.getByPlaceholder(/Message/);
  await box.fill("/co");
  const list = page.getByRole("listbox", { name: "Commands" });
  await expect(list).toBeVisible();
  await box.press("Tab");
  await expect(box).toHaveValue("/compact ");
  await expect(box).toBeFocused();

  await box.fill("/c");
  await expect(list).toBeVisible();
  await box.press("Escape");
  await expect(list).toBeHidden();
  await expect(box).toHaveValue("/c");
  // a plain message opens no list
  await box.fill("hello /compact");
  await expect(list).toBeHidden();
});

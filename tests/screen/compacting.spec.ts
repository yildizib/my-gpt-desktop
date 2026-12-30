import { expect, type Page, test } from "@playwright/test";
import { chat, installTauriMock, message } from "./tauri-mock";

const filler = (chars: number) => "lorem ipsum ".repeat(Math.ceil(chars / 12));
const history = Array.from({ length: 10 }, (_, index) =>
  message(index + 1, "c1", index % 2 === 0 ? "user" : "assistant", filler(60)),
);
const parts = Array.from({ length: 8 }, (_, index) => `part${index} ${"word ".repeat(30)}`);

async function open(page: Page, extra: Record<string, unknown> = {}) {
  await installTauriMock(page, {
    chats: [{ ...chat("c1", "Long"), model: "claude-sonnet-4" }],
    messages: history,
    summaryChunks: parts,
    summaryDelayMs: 150,
    ...extra,
  });
  await page.goto("/");
  await expect(page.locator(".messages")).toBeVisible();
}

async function compact(page: Page) {
  const box = page.getByPlaceholder(/Message/);
  await box.fill("/compact");
  await box.press("Enter");
}

test("E27_C9 the last line reads Compacting with a growing percentage, then the card follows", async ({
  page,
}) => {
  await open(page);
  await compact(page);
  const line = page.getByRole("status", { name: "Compacting" });
  await expect(line).toContainText("Compacting…");
  const percent = line.locator(".compacting-percent");
  await expect(percent).not.toHaveText("0%");
  const first = Number.parseInt((await percent.textContent()) ?? "0", 10);
  await expect
    .poll(async () => Number.parseInt((await percent.textContent()) ?? "0", 10))
    .toBeGreaterThan(first);
  // it is the last item of the list
  await expect(page.locator(".messages .compacting-line")).toBeVisible();

  const card = page.getByRole("article", { name: "Compacted" });
  await expect(card).toBeVisible({ timeout: 5_000 });
  await expect(line).toBeHidden();
  await expect(card).toContainText(/\d+k? → \d+k? tokens/);
  await expect(card).toContainText("part0");
  await expect(card).toContainText("part7");
});

test("E27_C9 Stop ends the compaction and leaves no card or marker", async ({ page }) => {
  await open(page, { summaryDelayMs: 300 });
  await compact(page);
  const line = page.getByRole("status", { name: "Compacting" });
  await expect(line).toBeVisible();
  await line.getByRole("button", { name: "■ Stop" }).click();
  await expect(line).toBeHidden();
  await expect(page.getByRole("article", { name: "Compacted" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Earlier messages summarized" })).toHaveCount(0);
  await expect(page.locator(".answer-error, [role=alert]")).toHaveCount(0);
});

test("E27_C10 the card is still there when the chat is opened again", async ({ page }) => {
  await installTauriMock(page, {
    chats: [
      { ...chat("c1", "Long"), model: "claude-sonnet-4" },
      { ...chat("c2", "Other"), model: "claude-sonnet-4" },
    ],
    messages: [...history, message(11, "c2", "user", "elsewhere")],
    summaryChunks: ["The summary of it."],
  });
  await page.goto("/");
  const sidebar = page.getByRole("complementary", { name: "Chats and projects" });
  await sidebar.getByRole("button", { name: "Long" }).click();
  await compact(page);
  const card = page.getByRole("article", { name: "Compacted" });
  await expect(card).toContainText("The summary of it.");

  await sidebar.getByRole("button", { name: "Other" }).click();
  await expect(page.getByText("elsewhere")).toBeVisible();
  await expect(card).toHaveCount(0);
  await sidebar.getByRole("button", { name: "Long" }).click();
  await expect(card).toContainText("The summary of it.");
});

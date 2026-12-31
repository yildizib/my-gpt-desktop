import { expect, test } from "@playwright/test";
import { chat, installTauriMock, message } from "./tauri-mock";

const filler = (chars: number) => "lorem ipsum ".repeat(Math.ceil(chars / 12));

function history(sizes: number[]) {
  return sizes.map((size, index) =>
    message(index + 1, "c1", index % 2 === 0 ? "user" : "assistant", filler(size)),
  );
}

async function open(
  page: import("@playwright/test").Page,
  sizes: number[],
  extra: Record<string, unknown> = {},
) {
  await installTauriMock(page, {
    chats: [{ ...chat("c1", "Long"), model: "claude-sonnet-4" }],
    messages: history(sizes),
    titleReply: "The summary of it.",
    ...extra,
  });
  await page.goto("/");
}

test("E26_C7 /compact summarizes, sends no message and shows the tokens", async ({ page }) => {
  // short messages, so the whole list is in view and the virtual list draws the marker
  await open(page, [60, 60, 60, 60, 60, 60, 60, 60, 60, 60]);
  const box = page.getByPlaceholder(/Message/);
  await box.fill("/compact");
  await box.press("Enter");
  await expect(box).toHaveValue("");
  // since E27 the tokens before and after are on the card in the chat (E27-C10)
  await expect(page.getByRole("article", { name: "Compacted" })).toContainText(
    /\d+k? → \d+k? tokens/,
  );
  // the command went to no chat turn and did not become a message
  expect(
    await page.evaluate(() => (window as never as { __sentRequests: unknown[] }).__sentRequests),
  ).toHaveLength(0);
  await expect(page.getByText("/compact", { exact: true })).toHaveCount(0);
});

test("E26_C9 the header has no token use or Compact now, and a marker opens its segment", async ({
  page,
}) => {
  await open(page, [60, 60, 60, 60, 60, 60, 60, 60, 60, 60]);
  await expect(page.locator(".ctx-use")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Compact now" })).toHaveCount(0);
  await expect(page.getByText("Earlier messages summarized")).toHaveCount(0);
  const box = page.getByPlaceholder(/Message/);
  await box.fill("/compact keep the names");
  await box.press("Enter");
  const marker = page.getByRole("button", { name: "Earlier messages summarized" });
  await expect(marker).toBeVisible();
  await marker.click();
  await expect(page.locator(".summary-marker").getByText("The summary of it.")).toBeVisible();
});

test("E25_C17 Settings has the automatic switch and the threshold, and they are kept", async ({
  page,
}) => {
  await open(page, [100]);
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("tab", { name: "General" }).click();
  const auto = page.getByRole("switch", { name: "Compact long chats automatically" });
  await expect(auto).toHaveAttribute("aria-checked", "true");
  await auto.click();
  await expect(auto).toHaveAttribute("aria-checked", "false");
  await page.reload();
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("tab", { name: "General" }).click();
  await expect(
    page.getByRole("switch", { name: "Compact long chats automatically" }),
  ).toHaveAttribute("aria-checked", "false");
  const threshold = page.getByLabel("Compaction threshold (percent of the context)");
  await expect(threshold).toBeDisabled();
});

test("E26_C10 the compaction settings sit in General, not in Appearance", async ({ page }) => {
  await open(page, [100]);
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("tab", { name: "Appearance" }).click();
  await expect(page.getByRole("switch", { name: "Dark theme" })).toBeVisible();
  await expect(page.getByRole("switch", { name: "Compact long chats automatically" })).toHaveCount(
    0,
  );
  await page.getByRole("tab", { name: "General" }).click();
  await expect(page.getByRole("heading", { name: "General" })).toBeVisible();
  const threshold = page.getByLabel("Compaction threshold (percent of the context)");
  await threshold.fill("70");
  await page.reload();
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("tab", { name: "General" }).click();
  await expect(page.getByLabel("Compaction threshold (percent of the context)")).toHaveValue("70");
});

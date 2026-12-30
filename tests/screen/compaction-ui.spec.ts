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

test("E25_C15 the header shows the context use and turns amber past 80 %", async ({ page }) => {
  await open(page, [3500, 3500, 3500, 3500]);
  const small = page.locator(".ctx-use");
  await expect(small).toHaveText(/^\d+k? \/ 200k$/);
  await expect(small).not.toHaveClass(/warn/);

  const big = await page.context().newPage();
  await open(big, [200_000, 200_000, 200_000, 200_000]); // about 230k tokens
  await expect(big.locator(".ctx-use")).toHaveClass(/warn/);
});

test("E25_C16 Compact now summarizes and a marker opens the summary", async ({ page }) => {
  // short messages, so the whole list is in view and the virtual list draws the marker
  await open(page, [60, 60, 60, 60, 60, 60, 60, 60, 60, 60]);
  await expect(page.getByText("Earlier messages summarized")).toHaveCount(0);
  await page.getByRole("button", { name: "Compact now" }).click();
  const marker = page.getByRole("button", { name: "Earlier messages summarized" });
  await expect(marker).toBeVisible();
  await marker.click();
  await expect(page.getByText("The summary of it.")).toBeVisible();
});

test("E25_C17 Settings has the automatic switch and the threshold, and they are kept", async ({
  page,
}) => {
  await open(page, [100]);
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("tab", { name: "Appearance" }).click();
  const auto = page.getByRole("switch", { name: "Compact long chats automatically" });
  await expect(auto).toHaveAttribute("aria-checked", "true");
  await auto.click();
  await expect(auto).toHaveAttribute("aria-checked", "false");
  await page.reload();
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("tab", { name: "Appearance" }).click();
  await expect(
    page.getByRole("switch", { name: "Compact long chats automatically" }),
  ).toHaveAttribute("aria-checked", "false");
  const threshold = page.getByLabel("Compaction threshold (percent of the context)");
  await expect(threshold).toBeDisabled();
});

import { expect, test } from "@playwright/test";
import { chat, installTauriMock } from "./tauri-mock";

test("E07_C4 only OpenAI is offered: its cards, its dot and no Gemini or Claude", async ({
  page,
}) => {
  await installTauriMock(page, { chats: [chat("c1", "First chat")] });
  await page.goto("/");
  await expect(page.getByTestId("conn-openai")).toBeVisible();
  await expect(page.getByTestId("conn-gemini")).toHaveCount(0);
  await expect(page.getByTestId("conn-claude")).toHaveCount(0);

  await page.getByRole("button", { name: /Settings/ }).click();
  await page.getByRole("button", { name: "Add connection" }).click();
  const kinds = await page.getByLabel("Kind").locator("option").allTextContents();
  expect(kinds).toContain("OpenAI API key");
  expect(kinds.filter((name) => /Gemini|Google|Claude/.test(name))).toEqual([]);
});

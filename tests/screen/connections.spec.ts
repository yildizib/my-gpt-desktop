import { expect, type Page, test } from "@playwright/test";
import { chat, installTauriMock } from "./tauri-mock";

test.beforeEach(async ({ page }) => {
  // Gemini and Claude are switched off by default (E07); these tests switch them on
  await page.addInitScript(() => localStorage.setItem("enabledProviders", "openai,gemini,claude"));
  await installTauriMock(page, { chats: [chat("c1", "First chat")] });
  await page.goto("/");
  await page.getByRole("button", { name: /Settings/ }).click();
});

const row = (page: Page, title: string) =>
  page.getByTestId("connection-row").filter({ hasText: title });

async function addKey(page: Page, kind: string, key: string) {
  await page.getByRole("button", { name: "Add connection" }).click();
  await page.getByLabel("Kind").selectOption({ label: kind });
  await page.getByLabel("API key").fill(key);
  await page.getByRole("button", { name: "Save key" }).click();
}

test("E04_C19 the Connections tab offers every kind and shows what is connected", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Add connection" }).click();
  const kinds = await page.getByLabel("Kind").locator("option").allTextContents();
  expect(kinds).toEqual([
    "ChatGPT account",
    "OpenAI API key",
    "Google account",
    "Gemini API key",
    "Claude API key",
  ]);
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.locator(".badge.ok")).toHaveCount(0);
});

test("E04_C30 the Claude API key is offered and the sidebar dot follows it", async ({ page }) => {
  const dot = page.getByTestId("conn-claude");
  await expect(dot).toHaveAttribute("data-on", "false");
  await addKey(page, "Claude API key", "sk-ant-test-value");
  await expect(dot).toHaveAttribute("data-on", "true");
});

test("E04_C20 saving and removing a key updates the list and the sidebar dot", async ({ page }) => {
  const dot = page.getByTestId("conn-gemini");
  await expect(dot).toHaveAttribute("data-on", "false");

  await addKey(page, "Gemini API key", "test-key-value");
  await expect(page.locator(".badge.ok")).toHaveCount(1);
  await expect(dot).toHaveAttribute("data-on", "true");

  await row(page, "Gemini API key").getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).last().click();
  await expect(page.locator(".badge.ok")).toHaveCount(0);
  await expect(dot).toHaveAttribute("data-on", "false");
});

test("E04_C21 a saved API key is never shown again", async ({ page }) => {
  await addKey(page, "Gemini API key", "super-secret-value");
  await expect(row(page, "Gemini API key")).toBeVisible();
  await expect(page.locator("body")).not.toContainText("super-secret-value");
  await row(page, "Gemini API key").getByRole("button", { name: "Update" }).click();
  await expect(page.getByLabel("API key")).not.toHaveValue(/super-secret-value/);
  await expect(page.locator("body")).not.toContainText("super-secret-value");
});

test("E04_C20 a connected dot is green and a disconnected one is grey", async ({ page }) => {
  const dotColor = (key: string) =>
    page
      .getByTestId(`conn-${key}`)
      .locator("i")
      .evaluate((element) => getComputedStyle(element).backgroundColor);
  const grey = await dotColor("gemini");
  await addKey(page, "Gemini API key", "test-key-value");
  await expect(page.getByTestId("conn-gemini")).toHaveAttribute("data-on", "true");
  const green = await dotColor("gemini");
  expect(green).not.toBe(grey);
  expect(green).toBe("rgb(15, 157, 88)");
});

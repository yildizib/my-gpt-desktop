import { expect, type Page, test } from "@playwright/test";
import { chat, installTauriMock } from "./tauri-mock";
import { chooseKind, kindOptions } from "./provider-kind";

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
  await page.getByRole("button", { name: "Add provider" }).click();
  await chooseKind(page, kind);
  await page.getByLabel("API key").fill(key);
  await page.getByRole("button", { name: "Save key" }).click();
}

test("E04_C19 the Connections tab offers every kind and shows what is connected", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Add provider" }).click();
  const kinds = await (await kindOptions(page)).allTextContents();
  expect(kinds).toEqual(["OpenAI OAuth", "OpenAI API", "Gemini OAuth", "Claude API", "Ollama API"]);
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.locator(".badge.ok")).toHaveCount(0);
});

test("E04_C30 the Claude API is offered and the sidebar dot follows it", async ({ page }) => {
  const dot = page.getByTestId("conn-claude");
  await expect(dot).toHaveAttribute("data-on", "false");
  await addKey(page, "Claude API", "sk-ant-test-value");
  await expect(dot).toHaveAttribute("data-on", "true");
});

test("E04_C20 saving and removing a key updates the list and the sidebar dot", async ({ page }) => {
  const dot = page.getByTestId("conn-openai");
  await expect(dot).toHaveAttribute("data-on", "false");

  await addKey(page, "OpenAI API", "test-key-value");
  await expect(page.locator(".badge.ok")).toHaveCount(1);
  await expect(dot).toHaveAttribute("data-on", "true");

  await row(page, "OpenAI API").getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).last().click();
  await expect(page.locator(".badge.ok")).toHaveCount(0);
  await expect(dot).toHaveAttribute("data-on", "false");
});

test("E04_C21 a saved API key is never shown again", async ({ page }) => {
  await addKey(page, "OpenAI API", "super-secret-value");
  await expect(row(page, "OpenAI API")).toBeVisible();
  await expect(page.locator("body")).not.toContainText("super-secret-value");
  await row(page, "OpenAI API").getByRole("button", { name: "Edit" }).click();
  await expect(page.getByLabel("API key")).not.toHaveValue(/super-secret-value/);
  await expect(page.locator("body")).not.toContainText("super-secret-value");
});

test("E04_C20 a connected dot is green and a disconnected one is grey", async ({ page }) => {
  const dotColor = (key: string) =>
    page
      .getByTestId(`conn-${key}`)
      .locator("i")
      .evaluate((element) => getComputedStyle(element).backgroundColor);
  const grey = await dotColor("openai");
  await addKey(page, "OpenAI API", "test-key-value");
  await expect(page.getByTestId("conn-openai")).toHaveAttribute("data-on", "true");
  const green = await dotColor("openai");
  expect(green).not.toBe(grey);
  expect(green).toBe("rgb(15, 157, 88)");
});

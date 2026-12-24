import { expect, test } from "@playwright/test";
import { chat, installTauriMock } from "./tauri-mock";

test.beforeEach(async ({ page }) => {
  // Gemini and Claude are switched off by default (E07); these tests switch them on
  await page.addInitScript(() => localStorage.setItem("enabledProviders", "openai,gemini,claude"));
  await installTauriMock(page, { chats: [chat("c1", "First chat")] });
  await page.goto("/");
  await page.getByRole("button", { name: /Settings/ }).click();
});

test("E04_C19 the Connections tab shows the cards with their status", async ({ page }) => {
  for (const title of [
    "ChatGPT account",
    "OpenAI API key",
    "Google account",
    "Gemini API key",
    "Claude API key",
  ]) {
    await expect(page.getByRole("heading", { name: new RegExp(title, "i") })).toBeVisible();
  }
  await expect(page.locator(".badge.ok")).toHaveCount(0);
});

test("E04_C30 the Claude API key card and the sidebar dot are offered", async ({ page }) => {
  await expect(page.getByRole("heading", { name: /Claude API key/ })).toBeVisible();
  const dot = page.getByTestId("conn-claude");
  await expect(dot).toHaveAttribute("data-on", "false");
  await page.getByLabel("Claude API key").fill("sk-ant-test-value");
  await page.getByRole("button", { name: "Save key" }).and(page.locator(":enabled")).click();
  await expect(dot).toHaveAttribute("data-on", "true");
});

test("E04_C20 saving and removing a key updates the card and the sidebar dot", async ({ page }) => {
  const dot = page.getByTestId("conn-gemini");
  await expect(dot).toHaveAttribute("data-on", "false");

  await page.getByLabel("Gemini API key").fill("test-key-value");
  await page.getByRole("button", { name: "Save key" }).and(page.locator(":enabled")).click();
  await expect(page.locator(".badge.ok")).toHaveCount(1);
  await expect(dot).toHaveAttribute("data-on", "true");

  await page.getByRole("button", { name: "Disconnect" }).click();
  await expect(page.locator(".badge.ok")).toHaveCount(0);
  await expect(dot).toHaveAttribute("data-on", "false");
});

test("E04_C21 a saved API key is never shown again", async ({ page }) => {
  await page.getByLabel("Gemini API key").fill("super-secret-value");
  await page.getByRole("button", { name: "Save key" }).and(page.locator(":enabled")).click();
  const input = page.getByLabel("Gemini API key");
  await expect(input).toBeDisabled();
  await expect(input).not.toHaveValue(/super-secret-value/);
  await expect(page.locator("body")).not.toContainText("super-secret-value");
});

test("E04_C20 a connected dot is green and a disconnected one is grey", async ({ page }) => {
  const dotColor = (key: string) =>
    page
      .getByTestId(`conn-${key}`)
      .locator("i")
      .evaluate((element) => getComputedStyle(element).backgroundColor);
  const grey = await dotColor("gemini");
  await page.getByLabel("Gemini API key").fill("test-key-value");
  await page.getByRole("button", { name: "Save key" }).and(page.locator(":enabled")).click();
  await expect(page.getByTestId("conn-gemini")).toHaveAttribute("data-on", "true");
  const green = await dotColor("gemini");
  expect(green).not.toBe(grey);
  expect(green).toBe("rgb(15, 157, 88)");
});

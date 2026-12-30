import { expect, test } from "@playwright/test";
import { chat, installTauriMock } from "./tauri-mock";

const status = (page: import("@playwright/test").Page) => page.locator(".conn > span");

test("E24_C1 only connected providers are shown, with a green dot", async ({ page }) => {
  await installTauriMock(page, {
    chats: [chat("c1", "First chat")],
    savedKeys: ["anthropic"],
  });
  await page.goto("/");
  await expect(page.getByTestId("conn-claude")).toHaveAttribute("data-on", "true");
  await expect(page.getByTestId("conn-gemini")).toHaveCount(0);
  await expect(page.getByTestId("conn-openai")).toHaveCount(0);
  await expect(page.locator(".conn .dot.on")).toHaveCount(1);
});

test("E24_C2 with nothing connected the status area shows nothing", async ({ page }) => {
  await installTauriMock(page, { chats: [chat("c1", "First chat")], noModels: true });
  await page.goto("/");
  await expect(page.getByRole("button", { name: /Settings/ })).toBeVisible();
  await expect(status(page)).toHaveCount(0);
  await expect(page.locator(".conn")).toHaveCount(0);
});

test("E24_C3 Ollama is shown when its provider is added", async ({ page }) => {
  await installTauriMock(page, {
    chats: [chat("c1", "First chat")],
    models: [{ id: "ollama:llama3", name: "llama3" }],
  });
  await page.goto("/");
  await expect(page.getByTestId("conn-ollama")).toHaveAttribute("data-on", "true");
});

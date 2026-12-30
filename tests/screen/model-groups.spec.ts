import { expect, test } from "@playwright/test";
import { chat, installTauriMock } from "./tauri-mock";

const MODELS = [
  { id: "claude-sonnet-5-5", name: "Claude Sonnet 5.5" },
  { id: "gpt-5", name: "GPT-5" },
  { id: "gemini-3.8-flash", name: "Gemini Flash" },
];

test("E23_C9 the model picker groups models under OpenAI, Gemini, Claude and Ollama", async ({
  page,
}) => {
  await installTauriMock(page, {
    chats: [chat("c1", "First chat")],
    models: MODELS,
    ollama: { running: true, models: ["llama3.2:3b"] },
  });
  await page.addInitScript(() =>
    localStorage.setItem(
      "localModel",
      JSON.stringify({ enabled: true, address: "http://127.0.0.1:11434", model: "" }),
    ),
  );
  await page.goto("/");
  await page.getByRole("combobox", { name: "Model" }).click();
  await expect(page.locator(".combo-group")).toHaveText(["OpenAI", "Gemini", "Claude", "Ollama"]);
  await expect(page.getByRole("option")).toHaveText([
    "GPT-5",
    "Gemini Flash",
    "Claude Sonnet 5.5",
    "llama3.2:3b (local)",
  ]);
});

test("E23_C10 a provider that is not added shows no group", async ({ page }) => {
  await installTauriMock(page, {
    chats: [chat("c1", "First chat")],
    models: [{ id: "gpt-5", name: "GPT-5" }],
  });
  await page.goto("/");
  await page.getByRole("combobox", { name: "Model" }).click();
  await expect(page.locator(".combo-group")).toHaveText(["OpenAI"]);
});

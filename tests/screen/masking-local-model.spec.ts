import { expect, type Page, test } from "@playwright/test";
import { chat, installTauriMock } from "./tauri-mock";

async function open(page: Page, saved?: object) {
  if (saved) {
    await page.addInitScript(
      (value) => localStorage.setItem("localModel", value),
      JSON.stringify(saved),
    );
  }
  await installTauriMock(page, {
    chats: [chat("c1", "First chat")],
    ollama: { running: true, models: ["llama3.2:3b", "qwen3:8b"] },
  });
  await page.goto("/");
  await page.getByRole("button", { name: /Settings/ }).click();
  await page.getByRole("tab", { name: "Masking" }).click();
}

test("E23_C6 the Masking tab chooses the masking model from the added Ollama provider", async ({
  page,
}) => {
  await open(page, { enabled: true, address: "http://127.0.0.1:11434", model: "" });
  await expect(page.getByRole("heading", { name: "Mask with a local model" })).toBeVisible();
  const model = page.getByLabel("Ollama model");
  await expect(model.getByRole("option", { name: "qwen3:8b" })).toBeAttached();
  await model.selectOption("qwen3:8b");
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem("localModel") ?? "{}").model),
  ).toBe("qwen3:8b");
  await expect(page.getByRole("group", { name: "Masking rule text", exact: true })).toBeVisible();
});

test("E23_C7 without an Ollama provider the section says to add one in Providers first", async ({
  page,
}) => {
  await open(page);
  await expect(page.getByTestId("local-model-missing")).toContainText(
    "Add Ollama in Providers first",
  );
  await expect(page.getByLabel("Ollama model")).toHaveCount(0);
  await page.getByRole("button", { name: "Open Providers" }).click();
  await expect(page.getByRole("button", { name: "Add provider" })).toBeVisible();
});

test("E23_C7 deleting the Ollama provider hides the model choice again", async ({ page }) => {
  await open(page, { enabled: true, address: "http://127.0.0.1:11434", model: "qwen3:8b" });
  await page.getByRole("tab", { name: "Providers" }).click();
  await page.getByRole("button", { name: "Delete Ollama API" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).last().click();
  await page.getByRole("tab", { name: "Masking" }).click();
  await expect(page.getByTestId("local-model-missing")).toBeVisible();
});

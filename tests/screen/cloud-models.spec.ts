import { expect, type Page, test } from "@playwright/test";
import { chat, installTauriMock } from "./tauri-mock";

async function seedOllama(page: Page) {
  await page.addInitScript(() => {
    if (localStorage.getItem("localModel") === null) {
      localStorage.setItem(
        "localModel",
        JSON.stringify({ enabled: true, address: "http://127.0.0.1:11434", model: "" }),
      );
    }
  });
}

async function openCard(page: Page) {
  await seedOllama(page);
  await installTauriMock(page, {
    chats: [chat("c1", "First chat")],
    ollama: { running: true, models: ["gemma4:e2b", "gemma4:31b-cloud"] },
  });
  await page.goto("/");
  await page.getByRole("button", { name: /Settings/ }).click();
  await page.getByRole("tab", { name: "Masking" }).click();
}

const cloudSwitch = (page: Page) => page.getByLabel(/Allow Ollama cloud models/);

test("E14_C17 a cloud model is hidden in the picker by default and the card says so", async ({
  page,
}) => {
  await openCard(page);

  await expect(page.getByRole("option", { name: "gemma4:e2b" })).toBeAttached();
  await expect(page.getByRole("option", { name: /31b-cloud/ })).toHaveCount(0);
  await expect(page.getByTestId("cloud-hidden")).toContainText("1 model runs on Ollama's servers");
  await expect(cloudSwitch(page)).not.toBeChecked();
});

test("E14_C18_E14_C19 allowing cloud models shows them marked as cloud, not local", async ({
  page,
}) => {
  await openCard(page);
  await cloudSwitch(page).check();

  await expect(
    page.getByRole("option", { name: "gemma4:31b-cloud (cloud, not local)" }),
  ).toBeAttached();
  await expect(page.getByRole("option", { name: "gemma4:e2b", exact: true })).toBeAttached();
  await expect(page.getByTestId("cloud-hidden")).toHaveCount(0);
});

test("E14_C20 turning cloud models off again removes a chosen cloud model", async ({ page }) => {
  await openCard(page);
  await cloudSwitch(page).check();
  await page.getByLabel("Ollama model").selectOption("gemma4:31b-cloud");
  await expect(page.getByLabel("Ollama model")).toHaveValue("gemma4:31b-cloud");

  await cloudSwitch(page).uncheck();

  await expect(page.getByLabel("Ollama model")).toHaveValue("");
  await expect(page.getByRole("option", { name: /31b-cloud/ })).toHaveCount(0);
});

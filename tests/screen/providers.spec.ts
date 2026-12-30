import { expect, type Page, test } from "@playwright/test";
import { chat, installTauriMock, type MockOptions } from "./tauri-mock";

async function open(page: Page, options: MockOptions = {}) {
  await installTauriMock(page, {
    chats: [chat("c1", "First chat")],
    ollama: { running: true, models: ["llama3.2:3b", "qwen3:8b"] },
    ...options,
  });
  await page.goto("/");
  await page.getByRole("button", { name: /Settings/ }).click();
}

const rows = (page: Page) => page.getByTestId("connection-row");
const row = (page: Page, name: string) => rows(page).filter({ hasText: name });
const form = (page: Page) => page.getByTestId("connection-form");

async function openAddMenu(page: Page) {
  await page.getByRole("button", { name: "Add provider" }).click();
}

test("E23_C1 the Add menu lists the five kinds and disables the ones already added", async ({
  page,
}) => {
  await open(page, { savedKeys: ["anthropic"] });
  await openAddMenu(page);
  const options = form(page).getByLabel("Kind").locator("option");
  expect(await options.allTextContents()).toEqual([
    "OpenAI OAuth",
    "OpenAI API",
    "Gemini OAuth",
    "Claude API",
    "Ollama API",
  ]);
  await expect(options.filter({ hasText: "Claude API" })).toBeDisabled();
  await expect(options.filter({ hasText: "OpenAI API" })).toBeEnabled();
});

test("E23_C2 an API key provider is added, listed, edited and deleted from its own form", async ({
  page,
}) => {
  await open(page);
  await openAddMenu(page);
  await form(page).getByLabel("Kind").selectOption({ label: "OpenAI API" });
  await form(page).getByLabel("API key").fill("sk-test-value");
  await page.getByRole("button", { name: "Save key" }).click();
  await expect(row(page, "OpenAI API")).toContainText("Saved in the vault");
  await row(page, "OpenAI API").getByRole("button", { name: "Edit" }).click();
  await expect(form(page).getByLabel("API key")).toHaveValue("");
  await form(page).getByRole("button", { name: "Back" }).click();
  await row(page, "OpenAI API").getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).last().click();
  await expect(rows(page)).toHaveCount(0);
});

test("E23_C2 OAuth sign-in and an Ollama address are added with their own forms", async ({
  page,
}) => {
  await open(page);
  await openAddMenu(page);
  await form(page).getByLabel("Kind").selectOption({ label: "OpenAI OAuth" });
  await page.getByRole("button", { name: "Continue with ChatGPT" }).click();
  await expect(row(page, "OpenAI OAuth")).toContainText("Connected");

  await openAddMenu(page);
  await form(page).getByLabel("Kind").selectOption({ label: "Ollama API" });
  await expect(form(page).getByLabel("Address")).toHaveValue("http://127.0.0.1:11434");
  await form(page).getByLabel("Address").fill("http://127.0.0.1:11500");
  await page.getByRole("button", { name: "Save address" }).click();
  await expect(row(page, "Ollama API")).toContainText("http://127.0.0.1:11500");
});

test("E23_C3 deleting asks first, removes the vault key, and signs OAuth out", async ({ page }) => {
  await open(page, { savedKeys: ["anthropic"], chatgptEmail: "dana@acme.example" });
  await row(page, "Claude API").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("dialog")).toContainText("removed from the vault");
  await page.getByRole("button", { name: "Keep it" }).click();
  await expect(row(page, "Claude API")).toBeVisible();

  await row(page, "Claude API").getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).last().click();
  await expect(row(page, "Claude API")).toHaveCount(0);

  await row(page, "OpenAI OAuth").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("dialog")).toContainText("signed out");
  await page.getByRole("button", { name: "Delete", exact: true }).last().click();
  await expect(row(page, "OpenAI OAuth")).toHaveCount(0);
});

test("E23_C4 Test fetches the model list and shows the count or a readable error", async ({
  page,
}) => {
  await open(page, {
    savedKeys: ["anthropic"],
    models: [
      { id: "claude-sonnet-5-5", name: "Claude Sonnet 5.5" },
      { id: "claude-haiku-5-5", name: "Claude Haiku 5.5" },
    ],
  });
  await row(page, "Claude API").getByRole("button", { name: "Test" }).click();
  await expect(row(page, "Claude API")).toContainText("✓ 2 models");
});

test("E23_C4 Test of Ollama counts its models, and says so when it is not running", async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      "localModel",
      JSON.stringify({ enabled: true, address: "http://127.0.0.1:11434" }),
    ),
  );
  await open(page);
  await row(page, "Ollama API").getByRole("button", { name: "Test" }).click();
  await expect(row(page, "Ollama API")).toContainText("✓ 2 models");
});

test("E23_C4 a provider that cannot be reached shows why", async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      "localModel",
      JSON.stringify({ enabled: true, address: "http://127.0.0.1:11434" }),
    ),
  );
  await open(page, { ollama: { running: false, models: [] } });
  await row(page, "Ollama API").getByRole("button", { name: "Test" }).click();
  await expect(row(page, "Ollama API")).toContainText("Ollama is not running at this address.");
});

test("E23_C5 the Connections and Ollama tabs are gone", async ({ page }) => {
  await open(page);
  const names = await page.getByRole("tab").allTextContents();
  expect(names).toEqual(["Providers", "Masking", "Tools", "Tags", "Vault", "Appearance"]);
});

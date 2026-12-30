import { expect, type Page, test } from "@playwright/test";
import { chat, installTauriMock, type MockOptions } from "./tauri-mock";

async function open(page: Page, options: MockOptions = {}) {
  await page.addInitScript(() => localStorage.setItem("enabledProviders", "openai,gemini,claude"));
  await installTauriMock(page, { chats: [chat("c1", "First chat")], ...options });
  await page.goto("/");
  await page.getByRole("button", { name: /Settings/ }).click();
}

const rows = (page: Page) => page.getByTestId("connection-row");
const row = (page: Page, name: string) => rows(page).filter({ hasText: name });
const addButton = (page: Page) => page.getByRole("button", { name: "Add connection" });
const form = (page: Page) => page.getByTestId("connection-form");

test("E21_C19 an empty list says what to do and Add connection is above it", async ({ page }) => {
  await open(page);
  await expect(rows(page)).toHaveCount(0);
  await expect(page.getByTestId("connections-empty")).toContainText("Add connection");
  const add = await addButton(page).boundingBox();
  const empty = await page.getByTestId("connections-empty").boundingBox();
  expect(add?.y ?? 99999).toBeLessThan(empty?.y ?? 0);
});

test("E21_C19 only what is connected is listed, with its kind, account and status", async ({
  page,
}) => {
  await open(page, { chatgptEmail: "dana@acme.example", savedKeys: ["anthropic"] });
  await expect(rows(page)).toHaveCount(2);
  await expect(row(page, "ChatGPT account")).toContainText("dana@acme.example");
  await expect(row(page, "ChatGPT account")).toContainText("Connected");
  await expect(row(page, "Claude API key")).toContainText("Saved in the keychain");
  for (const name of ["ChatGPT account", "Claude API key"]) {
    await expect(row(page, name).getByRole("button", { name: "Update" })).toBeVisible();
    await expect(row(page, name).getByRole("button", { name: "Delete" })).toBeVisible();
  }
  await expect(page.getByText("Gemini API key")).toHaveCount(0);
  const add = await addButton(page).boundingBox();
  const first = await rows(page).first().boundingBox();
  expect(add?.y ?? 99999).toBeLessThan(first?.y ?? 0);
});

test("E21_C20 Add connection opens a form that offers only kinds not connected yet", async ({
  page,
}) => {
  await open(page, { savedKeys: ["openai"] });
  await addButton(page).click();
  await expect(form(page)).toBeVisible();
  await expect(rows(page)).toHaveCount(0);
  const kinds = await form(page).getByLabel("Kind").locator("option").allTextContents();
  expect(kinds).toContain("ChatGPT account");
  expect(kinds).toContain("Claude API key");
  expect(kinds).not.toContain("OpenAI API key");
});

test("E21_C20 a new key is saved, listed and never shown again", async ({ page }) => {
  await open(page);
  await addButton(page).click();
  await form(page).getByLabel("Kind").selectOption({ label: "Claude API key" });
  await form(page).getByLabel("API key").fill("super-secret-value");
  await form(page).getByRole("button", { name: "Save key" }).click();
  await expect(form(page)).toHaveCount(0);
  await expect(row(page, "Claude API key")).toBeVisible();
  await expect(page.getByTestId("conn-claude")).toHaveAttribute("data-on", "true");
  await expect(page.locator("body")).not.toContainText("super-secret-value");

  await row(page, "Claude API key").getByRole("button", { name: "Update" }).click();
  await expect(form(page).getByLabel("API key")).toHaveValue("");
  await expect(page.locator("body")).not.toContainText("super-secret-value");
});

test("E21_C20 Cancel and a failed save keep the saved key", async ({ page }) => {
  await open(page, { savedKeys: ["anthropic"], failKeySave: "The keychain is locked." });
  await row(page, "Claude API key").getByRole("button", { name: "Update" }).click();
  await form(page).getByLabel("API key").fill("a-new-key");
  await form(page).getByRole("button", { name: "Save key" }).click();
  await expect(page.getByRole("alert")).toContainText("The keychain is locked.");
  await expect(form(page)).toBeVisible();
  await expect(form(page).getByLabel("API key")).toHaveValue("a-new-key");

  await page.getByRole("button", { name: "Back" }).click();
  await page.getByRole("button", { name: "Discard changes" }).click();
  await expect(row(page, "Claude API key")).toBeVisible();
  await expect(page.getByTestId("conn-claude")).toHaveAttribute("data-on", "true");
});

test("E21_C21 Update of the ChatGPT account signs in again", async ({ page }) => {
  await open(page, { chatgptEmail: "dana@acme.example" });
  await row(page, "ChatGPT account").getByRole("button", { name: "Update" }).click();
  await expect(row(page, "ChatGPT account")).toContainText("me@example.test");
  expect(
    await page.evaluate(() => (window as never as { __oauthSignIns: number }).__oauthSignIns),
  ).toBe(1);
});

test("E21_C21 Delete asks first, then removes the key; the list and the sidebar dot follow", async ({
  page,
}) => {
  await open(page, { savedKeys: ["google"] });
  await expect(page.getByTestId("conn-gemini")).toHaveAttribute("data-on", "true");
  await row(page, "Gemini API key").getByRole("button", { name: "Delete" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete Gemini API key?" });
  await dialog.getByRole("button", { name: "Keep it" }).click();
  await expect(row(page, "Gemini API key")).toBeVisible();

  await row(page, "Gemini API key").getByRole("button", { name: "Delete" }).click();
  await dialog.getByRole("button", { name: "Delete" }).click();
  await expect(rows(page)).toHaveCount(0);
  await expect(page.getByTestId("conn-gemini")).toHaveAttribute("data-on", "false");
});

test("E21_C21 Delete of the ChatGPT account signs out", async ({ page }) => {
  await open(page, { chatgptEmail: "dana@acme.example" });
  await row(page, "ChatGPT account").getByRole("button", { name: "Delete" }).click();
  await page
    .getByRole("dialog", { name: "Delete ChatGPT account?" })
    .getByRole("button", { name: "Delete" })
    .click();
  await expect(rows(page)).toHaveCount(0);
  await expect(page.getByTestId("conn-openai")).toHaveAttribute("data-on", "false");
});

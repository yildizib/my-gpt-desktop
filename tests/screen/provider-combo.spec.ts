import { expect, type Page, test } from "@playwright/test";
import { chat, installTauriMock } from "./tauri-mock";

async function open(page: Page, savedKeys: string[] = []) {
  await installTauriMock(page, { chats: [chat("c1", "First chat")], savedKeys });
  await page.goto("/");
  await page.getByRole("button", { name: /Settings/ }).click();
  await page.getByRole("button", { name: "Add provider" }).click();
}

const box = (page: Page) => page.getByRole("combobox", { name: "Kind" });
const options = (page: Page) => page.getByRole("listbox").getByRole("option");

test("E23_C14 typing in the Kind box filters the kinds and an empty result says No match", async ({
  page,
}) => {
  await open(page);
  await box(page).click();
  await expect(options(page)).toHaveCount(5);
  await box(page).fill("gem");
  await expect(options(page)).toHaveText(["Gemini OAuth"]);
  await box(page).fill("zzz");
  await expect(options(page)).toHaveCount(0);
  await expect(page.getByRole("listbox")).toContainText("No match");
  await box(page).fill("api");
  await expect(options(page)).toHaveText(["OpenAI API", "Claude API", "Ollama API"]);
});

test("E23_C15 the list works with the keyboard and the mouse, and added kinds cannot be chosen", async ({
  page,
}) => {
  await open(page, ["anthropic"]);
  await box(page).click();
  await expect(options(page).filter({ hasText: "Claude API" })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await options(page).filter({ hasText: "Claude API" }).click({ force: true });
  await expect(box(page)).toHaveValue("OpenAI OAuth");

  await box(page).fill("ollama");
  await box(page).press("Enter");
  await expect(box(page)).toHaveValue("Ollama API");
  await expect(page.getByLabel("Address")).toBeVisible();
  await expect(page.getByRole("listbox")).toHaveCount(0);

  await box(page).click();
  await box(page).press("ArrowDown");
  await box(page).press("Enter");
  await expect(box(page)).not.toHaveValue("Ollama API");
  await box(page).press("Escape");
  await expect(page.getByRole("listbox")).toHaveCount(0);

  await box(page).click();
  await options(page).filter({ hasText: "OpenAI API" }).click();
  await expect(box(page)).toHaveValue("OpenAI API");
  await expect(page.getByLabel("API key")).toBeVisible();
});

test("E23_C16 the combo has combobox and listbox roles and marks the chosen row", async ({
  page,
}) => {
  await open(page);
  await expect(box(page)).toHaveAttribute("aria-expanded", "false");
  await box(page).click();
  await expect(box(page)).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("listbox", { name: "Kind" })).toBeVisible();
  await expect(options(page).first()).toHaveAttribute("aria-selected", "true");
  await expect(options(page).first()).toHaveCSS("cursor", "pointer");
});

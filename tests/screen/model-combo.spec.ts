import { expect, test } from "@playwright/test";
import { chat, installTauriMock } from "./tauri-mock";

const MODELS = [
  { id: "gpt-5", name: "GPT-5" },
  { id: "gpt-5-mini", name: "GPT-5 mini" },
  { id: "claude-sonnet-5-5", name: "Claude Sonnet 5.5" },
  { id: "gemini-3.8-flash", name: "Gemini Flash" },
];

const box = (page: import("@playwright/test").Page) =>
  page.getByRole("combobox", { name: "Model" });

test.beforeEach(async ({ page }) => {
  await installTauriMock(page, { chats: [chat("c1", "First chat")], models: MODELS });
  await page.goto("/");
});

test("E24_C4 typing filters the models and no match says so", async ({ page }) => {
  await box(page).click();
  await box(page).fill("5 mini");
  await expect(page.getByRole("option")).toHaveText(["GPT-5 mini"]);
  await box(page).fill("zzz");
  await expect(page.getByRole("option")).toHaveCount(0);
  await expect(page.getByText("No match")).toBeVisible();
});

test("E24_C5 the list keeps provider headings and drops empty groups", async ({ page }) => {
  await box(page).click();
  await expect(page.locator(".combo-group")).toHaveText(["OpenAI", "Gemini", "Claude"]);
  await box(page).fill("claude");
  await expect(page.locator(".combo-group")).toHaveText(["Claude"]);
});

test("E24_C6 keyboard and mouse choose the model and the box shows its name", async ({ page }) => {
  await box(page).click();
  await box(page).fill("gemini");
  await page.keyboard.press("Enter");
  await expect(box(page)).toHaveValue("Gemini Flash");
  await expect(page.getByRole("option")).toHaveCount(0);

  await box(page).click();
  await page.getByRole("option", { name: "Claude Sonnet 5.5" }).click();
  await expect(box(page)).toHaveValue("Claude Sonnet 5.5");

  await box(page).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("option")).toHaveCount(0);
  await expect(box(page)).toHaveValue("Claude Sonnet 5.5");
});

test("E24_C7 the box has combobox and listbox roles and a styled list that opens upwards", async ({
  page,
}) => {
  await box(page).click();
  await expect(box(page)).toHaveAttribute("aria-expanded", "true");
  const list = page.getByRole("listbox", { name: "Models" });
  await expect(list).toBeVisible();
  const [listBox, inputBox] = await Promise.all([list.boundingBox(), box(page).boundingBox()]);
  expect(listBox && inputBox && listBox.y + listBox.height <= inputBox.y).toBe(true);
  await expect(page.locator(".combo-option.chosen")).toHaveCount(1);
});

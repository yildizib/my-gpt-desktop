import { expect, test } from "@playwright/test";
import { chat, installTauriMock } from "./tauri-mock";

const NAMES = ["Alpha", "Beta", "Research notes"];

const box = (page: import("@playwright/test").Page) =>
  page.getByRole("combobox", { name: "Move to project" });

test.beforeEach(async ({ page }) => {
  await installTauriMock(page, { chats: [chat("c1", "First chat")], projectNames: NAMES });
  await page.goto("/");
});

test("E24_C8 typing filters the projects and no match says so", async ({ page }) => {
  await box(page).click();
  await box(page).fill("res");
  await expect(page.getByRole("option")).toHaveText(["Research notes"]);
  await box(page).fill("zzz");
  await expect(page.getByRole("option")).toHaveCount(0);
  await expect(page.getByText("No match")).toBeVisible();
});

test("E24_C9 choose with the keyboard and the mouse, and go back to No project", async ({
  page,
}) => {
  await box(page).click();
  await box(page).fill("beta");
  await page.keyboard.press("Enter");
  await expect(box(page)).toHaveValue("Beta");

  await box(page).click();
  await page.getByRole("option", { name: "Alpha" }).click();
  await expect(box(page)).toHaveValue("Alpha");

  await box(page).click();
  await page.getByRole("option", { name: "No project" }).click();
  await expect(box(page)).toHaveValue("No project");

  await box(page).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("option")).toHaveCount(0);
});

test("E24_C10 the project box has the roles and the same styled list as the model box", async ({
  page,
}) => {
  await box(page).click();
  await expect(box(page)).toHaveAttribute("aria-expanded", "true");
  const list = page.getByRole("listbox", { name: "Projects" });
  await expect(list).toBeVisible();
  await expect(list).toHaveClass(/combo-list/);
  await expect(page.locator(".combo-option.chosen")).toHaveText("No project");
  const radius = await box(page).evaluate((el) => getComputedStyle(el).borderTopLeftRadius);
  const modelRadius = await page
    .getByRole("combobox", { name: "Model" })
    .evaluate((el) => getComputedStyle(el).borderTopLeftRadius);
  expect(radius).toBe(modelRadius);
});

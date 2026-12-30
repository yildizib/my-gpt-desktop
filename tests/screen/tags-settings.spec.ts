import { expect, type Page, test } from "@playwright/test";
import { chat, installTauriMock, tag } from "./tauri-mock";

async function open(page: Page, tags = [tag("t1", "Work", "#ff0000"), tag("t2", "Home")]) {
  await installTauriMock(page, {
    chats: [chat("c1", "One"), chat("c2", "Two")],
    tags,
    chatTags: tags.length > 0 ? ["c1", "c2"].map((chatId) => ({ chatId, tagId: "t1" })) : [],
  });
  await page.goto("/");
  await page.getByRole("button", { name: /Settings/ }).click();
  await page.getByRole("tab", { name: "Tags" }).click();
}

const form = (page: Page) => page.getByTestId("tag-form");
const rows = (page: Page) => page.getByTestId("tag-row");
const add = (page: Page) => page.getByRole("button", { name: "Add tag" });
const save = (page: Page) => form(page).getByRole("button", { name: "Save" });

test("E20_C23 Add tag is above the list, and each tag is one line", async ({ page }) => {
  await open(page);
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).first()).toContainText("Work");
  await expect(rows(page).first()).toContainText("2 chats");
  await expect(rows(page).last()).toContainText("0 chats");
  await expect(rows(page).first().getByRole("button", { name: "Edit" })).toBeVisible();
  await expect(rows(page).first().getByRole("button", { name: "Delete" })).toBeVisible();
  await expect(page.locator(".main input")).toHaveCount(0);
  const button = await add(page).boundingBox();
  const first = await rows(page).first().boundingBox();
  expect((button?.y ?? 0) + (button?.height ?? 0)).toBeLessThanOrEqual(first?.y ?? 0);
});

test("E20_C23 without tags the tab says so and offers Add tag", async ({ page }) => {
  await open(page, []);
  await expect(page.getByText("No tags yet")).toBeVisible();
  await expect(add(page)).toBeVisible();
});

test("E20_C24 a tag is added and changed only by Save", async ({ page }) => {
  await open(page);
  await add(page).click();
  await expect(save(page)).toBeDisabled();
  await form(page).getByLabel("Name").fill("Travel");
  await form(page).getByRole("button", { name: "Cancel" }).click();
  await expect(rows(page)).toHaveCount(2);

  await add(page).click();
  await form(page).getByLabel("Name").fill("  Travel ");
  await form(page).getByLabel("Name").press("Enter");
  await expect(rows(page)).toHaveCount(3);
  await expect(rows(page).last()).toContainText("Travel");

  await rows(page).first().getByRole("button", { name: "Edit" }).click();
  await expect(form(page).getByLabel("Name")).toHaveValue("Work");
  await form(page).getByLabel("Name").fill("work");
  await form(page).getByLabel("Colour").fill("#00ff00");
  await save(page).click();
  await expect(rows(page).first()).toContainText("work");
  await expect(rows(page).first().locator(".tag-dot")).toHaveCSS(
    "background-color",
    "rgb(0, 255, 0)",
  );
});

test("E20_C24 an empty or taken name has its reason under the field", async ({ page }) => {
  await open(page);
  await add(page).click();
  await expect(form(page).getByRole("alert")).toHaveCount(0);
  await form(page).getByLabel("Name").fill("WORK");
  await expect(form(page).getByRole("alert")).toContainText("already a tag");
  await expect(save(page)).toBeDisabled();
  await form(page).getByLabel("Name").press("Enter");
  await expect(form(page)).toBeVisible();
  await form(page).getByLabel("Name").fill(" ");
  await expect(form(page).getByRole("alert")).toContainText("Enter a name");
  await expect(save(page)).toBeDisabled();
});

test("E20_C24 a failed save keeps the form and the typed name", async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const internals = (
      window as unknown as {
        __TAURI_INTERNALS__: { invoke(cmd: string, ...rest: unknown[]): Promise<unknown> };
      }
    ).__TAURI_INTERNALS__;
    const invoke = internals.invoke;
    internals.invoke = (cmd, ...rest) =>
      cmd === "create_tag" ? Promise.reject("The disk is full.") : invoke(cmd, ...rest);
  });
  await add(page).click();
  await form(page).getByLabel("Name").fill("Travel");
  await save(page).click();
  await expect(page.locator(".error-bar")).toContainText("The disk is full.");
  await expect(form(page).getByLabel("Name")).toHaveValue("Travel");
});

test("E20_C25 Delete and leaving with changes ask first", async ({ page }) => {
  await open(page);
  await rows(page).first().getByRole("button", { name: "Delete" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete this tag?" });
  await expect(dialog).toContainText("2 chats");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(rows(page)).toHaveCount(2);
  await rows(page).first().getByRole("button", { name: "Delete" }).click();
  await dialog.getByRole("button", { name: "Delete tag" }).click();
  await expect(rows(page)).toHaveCount(1);

  await add(page).click();
  await form(page).getByLabel("Name").fill("Travel");
  await form(page).getByRole("button", { name: "Back" }).click();
  await page.getByRole("button", { name: "Keep editing" }).click();
  await expect(form(page).getByLabel("Name")).toHaveValue("Travel");
  await page.getByRole("tab", { name: "Tools" }).click();
  await page.getByRole("button", { name: "Discard changes" }).click();
  await expect(page.getByRole("button", { name: "Add host" })).toBeVisible();
});

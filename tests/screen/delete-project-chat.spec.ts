import { expect, type Page, test } from "@playwright/test";
import { chat, folder, installTauriMock, type MockChat } from "./tauri-mock";

const inProject = (id: string, title: string, projectId: string) =>
  ({ ...chat(id, title), projectId }) as MockChat;
const projectRow = (page: Page, name: string) =>
  page.locator(".row.proj").filter({ hasText: name });
const chatRow = (page: Page, title: string) =>
  page.locator(".chat-item").filter({ hasText: title });

async function open(page: Page, options: Parameters<typeof installTauriMock>[1]) {
  await installTauriMock(page, options);
  await page.goto("/");
  await expect(page.locator("nav")).toBeVisible();
}

test("E18_C2 an empty project is deleted from its row menu", async ({ page }) => {
  await open(page, { projectNames: ["Empty"], chats: [chat("c1", "Loose chat")] });
  await projectRow(page, "Empty")
    .getByRole("button", { name: /Project menu/ })
    .click();
  await page.getByRole("menuitem", { name: /Delete/ }).click();
  await expect(projectRow(page, "Empty")).toHaveCount(0);
});

test("E18_C2 delete is off with a reason while the project has folders or chats", async ({
  page,
}) => {
  await open(page, {
    projectNames: ["Busy", "WithFolder"],
    chats: [inProject("c1", "Inside", "p0")],
    folders: [folder("f1", "Docs", null, "p1")],
  });
  for (const name of ["Busy", "WithFolder"]) {
    await projectRow(page, name)
      .getByRole("button", { name: /Project menu/ })
      .click();
    const remove = page.getByRole("menuitem", { name: /Delete/ });
    await expect(remove).toHaveAttribute("aria-disabled", "true");
    await expect(remove).toContainText("Move them first");
    await remove.click({ force: true });
    await page.keyboard.press("Escape");
    await expect(projectRow(page, name)).toBeVisible();
  }
});

test("E18_C2 the project page deletes an empty project and closes, and explains a refusal", async ({
  page,
}) => {
  await open(page, {
    projectNames: ["Empty", "Busy"],
    chats: [chat("c1", "Loose chat"), inProject("c2", "Inside", "p1")],
  });
  await page.getByRole("button", { name: "Project settings: Busy" }).click();
  const busyDelete = page.getByRole("button", { name: "Delete project" });
  await expect(busyDelete).toBeDisabled();
  await expect(page.getByText("Move them first")).toBeVisible();

  await page.getByRole("button", { name: "Project settings: Empty" }).click();
  await page.getByRole("button", { name: "Delete project" }).click();
  await expect(projectRow(page, "Empty")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Delete project" })).toHaveCount(0);
});

test("E18_C3 a chat is deleted from its row menu and another chat opens", async ({ page }) => {
  await open(page, { chats: [chat("c1", "First chat"), chat("c2", "Second chat")] });
  await chatRow(page, "First chat").locator(".main-btn").click();
  await chatRow(page, "First chat").getByRole("button", { name: "Chat menu" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await expect(chatRow(page, "First chat")).toHaveCount(0);
  await expect(chatRow(page, "Second chat").locator(".main-btn")).toHaveAttribute(
    "aria-current",
    "true",
  );
});

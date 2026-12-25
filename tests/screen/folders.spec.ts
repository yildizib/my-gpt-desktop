import { expect, type Page, test } from "@playwright/test";
import { chat, folder, installTauriMock, type MockChat } from "./tauri-mock";

const inFolder = (id: string, title: string, folderId: string, projectId: string | null = null) =>
  ({ ...chat(id, title), folderId, projectId }) as MockChat;

const row = (page: Page, name: string) => page.locator(`[data-folder="${name}"]`);
const chatRow = (page: Page, title: string) =>
  page.locator(".chat-item").filter({ hasText: title });

async function open(page: Page, options: Parameters<typeof installTauriMock>[1]) {
  await installTauriMock(page, options);
  await page.goto("/");
  await expect(page.locator("nav")).toBeVisible();
}

test("E12_C5 the sidebar shows folders as a tree that opens and closes and is kept after a restart", async ({
  page,
}) => {
  await open(page, {
    chats: [chat("c1", "Loose chat"), inFolder("c2", "Q1 numbers", "f2")],
    folders: [folder("f1", "Reports"), folder("f2", "2026", "f1")],
  });
  await expect(row(page, "Reports")).toBeVisible();
  await expect(row(page, "2026")).toHaveCount(0);
  await expect(chatRow(page, "Q1 numbers")).toHaveCount(0);

  await row(page, "Reports").locator(".main-btn").click();
  await row(page, "2026").locator(".main-btn").click();
  await expect(chatRow(page, "Q1 numbers")).toBeVisible();
  await expect(row(page, "Reports").locator(".count")).toHaveText("1");

  await page.reload();
  await expect(chatRow(page, "Q1 numbers")).toBeVisible();

  await row(page, "Reports").locator(".main-btn").click();
  await expect(row(page, "2026")).toHaveCount(0);
  await page.reload();
  await expect(row(page, "Reports")).toBeVisible();
  await expect(row(page, "2026")).toHaveCount(0);
});

test("E12_C5 a folder in a project shows under the project", async ({ page }) => {
  await open(page, {
    projectNames: ["Infra"],
    chats: [chat("c1", "Loose chat")],
    folders: [folder("f1", "Runbooks", null, "p0")],
  });
  await expect(row(page, "Runbooks")).toBeVisible();
});

test("E12_C6 a folder is created, renamed and deleted from the sidebar", async ({ page }) => {
  await open(page, { chats: [chat("c1", "Loose chat")] });

  await page.getByRole("button", { name: "New folder" }).click();
  await page.getByLabel("New folder name").fill("Ideas");
  await page.keyboard.press("Enter");
  await expect(row(page, "Ideas")).toBeVisible();

  await row(page, "Ideas")
    .getByRole("button", { name: /Folder menu/ })
    .click();
  await page.getByRole("menuitem", { name: "Rename" }).click();
  await page.getByLabel("Rename folder Ideas").fill("Plans");
  await page.keyboard.press("Enter");
  await expect(row(page, "Plans")).toBeVisible();
  await expect(row(page, "Ideas")).toHaveCount(0);

  await row(page, "Plans")
    .getByRole("button", { name: /Folder menu/ })
    .click();
  await page.getByRole("menuitem", { name: /Delete/ }).click();
  await expect(row(page, "Plans")).toHaveCount(0);
});

test("E12_C6 Escape drops a new folder name and the right click opens the menu", async ({
  page,
}) => {
  await open(page, { chats: [chat("c1", "Loose chat")], folders: [folder("f1", "Reports")] });
  await page.getByRole("button", { name: "New folder" }).click();
  await page.getByLabel("New folder name").fill("Nope");
  await page.keyboard.press("Escape");
  await expect(page.getByLabel("New folder name")).toHaveCount(0);
  await expect(row(page, "Nope")).toHaveCount(0);

  await row(page, "Reports").click({ button: "right" });
  await expect(page.getByRole("menu", { name: /Folder menu: Reports/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
});

test("E12_C6 delete is off with a reason while the folder is not empty", async ({ page }) => {
  await open(page, {
    chats: [inFolder("c1", "Inside", "f1")],
    folders: [folder("f1", "Reports"), folder("f2", "Parent"), folder("f3", "Child", "f2")],
  });
  await row(page, "Reports")
    .getByRole("button", { name: /Folder menu/ })
    .click();
  const withChat = page.getByRole("menuitem", { name: /Delete/ });
  await expect(withChat).toHaveAttribute("aria-disabled", "true");
  await expect(withChat).toContainText("chats in it");
  await withChat.click({ force: true });
  await expect(row(page, "Reports")).toBeVisible();
  await page.keyboard.press("Escape");

  await row(page, "Parent")
    .getByRole("button", { name: /Folder menu/ })
    .click();
  await expect(page.getByRole("menuitem", { name: /Delete/ })).toContainText("folders in it");
});

test("E12_C7 a chat is moved into a folder with the Move to menu", async ({ page }) => {
  await open(page, {
    chats: [chat("c1", "Loose chat")],
    folders: [folder("f1", "Reports"), folder("f2", "2026", "f1")],
  });
  await chatRow(page, "Loose chat").getByRole("button", { name: "Chat menu" }).click();
  await page.getByRole("menuitem", { name: /Move to/ }).click();
  await page.getByRole("menuitem", { name: "Chats / Reports / 2026" }).click();

  // the folders open so the chat can be seen where it went
  await expect(row(page, "2026")).toBeVisible();
  await expect(chatRow(page, "Loose chat")).toBeVisible();
  await expect(row(page, "2026").locator(".count")).toHaveText("1");
});

test("E12_C7 a folder cannot be moved into itself or its own children", async ({ page }) => {
  await open(page, {
    chats: [chat("c1", "Loose chat")],
    folders: [folder("f1", "Reports"), folder("f2", "2026", "f1"), folder("f3", "Other")],
  });
  await row(page, "Reports")
    .getByRole("button", { name: /Folder menu/ })
    .click();
  await page.getByRole("menuitem", { name: /Move to/ }).click();

  await expect(page.getByRole("menuitem", { name: /Chats \/ Reports$/ })).toHaveCount(0);
  const own = page.getByRole("menuitem", { name: /Chats \/ Reports \/ 2026/ });
  await expect(own).toHaveAttribute("aria-disabled", "true");
  await expect(own).toContainText("itself or one of its own folders");

  await page.getByRole("menuitem", { name: /Chats \/ Other/ }).click();
  await expect(row(page, "Reports")).toBeVisible();
  await expect(page.locator(".folder-branch .folder-branch [data-folder='Reports']")).toHaveCount(
    1,
  );
});

test("E12_C7 a chat and a folder are moved by drag and drop", async ({ page }) => {
  await open(page, {
    chats: [chat("c1", "Loose chat")],
    folders: [folder("f1", "Reports"), folder("f2", "Archive")],
  });

  await chatRow(page, "Loose chat").dragTo(row(page, "Reports"));
  await expect(row(page, "Reports").locator(".count")).toHaveText("1");
  await expect(chatRow(page, "Loose chat")).toBeVisible();

  await row(page, "Archive").dragTo(row(page, "Reports"));
  await expect(page.locator(".folder-branch .folder-branch [data-folder='Archive']")).toHaveCount(
    1,
  );

  // dropping a folder onto its own child is refused with the reason
  await row(page, "Reports").dragTo(row(page, "Archive"));
  await expect(page.locator(".error-bar")).toContainText("itself or one of its own folders");
});

test("E12_C7 a chat dropped on the Chats title leaves its folder", async ({ page }) => {
  await open(page, {
    chats: [inFolder("c1", "Sorted chat", "f1")],
    folders: [folder("f1", "Reports")],
  });
  await row(page, "Reports").locator(".main-btn").click();
  await chatRow(page, "Sorted chat").dragTo(page.locator(".group-title", { hasText: "Chats" }));
  await expect(row(page, "Reports").locator(".count")).toHaveText("0");
  await expect(chatRow(page, "Sorted chat")).toBeVisible();
});

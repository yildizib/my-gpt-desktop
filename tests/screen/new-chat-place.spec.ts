import { expect, type Page, test } from "@playwright/test";
import { chat, folder, installTauriMock, type MockChat } from "./tauri-mock";

const sorted = (id: string, title: string, folderId: string, projectId: string | null = null) =>
  ({ ...chat(id, title), folderId, projectId }) as MockChat;

async function open(page: Page) {
  await installTauriMock(page, {
    projectNames: ["Infra"],
    chats: [chat("c1", "Loose chat"), sorted("c2", "Filed chat", "f1", "p0")],
    folders: [folder("f1", "Runbooks", null, "p0")],
  });
  await page.goto("/");
  await expect(page.locator("nav")).toBeVisible();
}

const newChatButton = (page: Page) => page.getByRole("button", { name: /^＋ New chat/ });

test("E12_C16 New chat opens in the selected folder and Cmd+N does the same", async ({ page }) => {
  await open(page);
  await page.locator('[data-folder="Runbooks"] .main-btn').click();
  await expect(newChatButton(page)).toContainText("New chat in Runbooks");

  await newChatButton(page).click();
  await expect(page.locator('[data-folder="Runbooks"] .count')).toHaveText("2");
  await expect(page.locator(".chat-item.active .title")).toHaveText("New chat");
  await expect(page.locator(".folder-branch").filter({ hasText: "New chat" })).toHaveCount(1);

  await page.keyboard.press("Meta+n");
  await expect(page.locator('[data-folder="Runbooks"] .count')).toHaveText("3");
});

test("E12_C16 New chat opens in the selected project", async ({ page }) => {
  await open(page);
  await page.locator(".row.proj .main-btn").click();
  await expect(newChatButton(page)).toContainText("New chat in Infra");
  await newChatButton(page).click();
  await expect(page.locator(".row.proj .count")).toHaveText("2");
});

test("E12_C17 the selected place is highlighted and the Chats title clears it", async ({
  page,
}) => {
  await open(page);
  await page.locator('[data-folder="Runbooks"] .main-btn').click();
  await expect(page.locator('[data-folder="Runbooks"]')).toHaveClass(/selected/);

  await page.getByRole("button", { name: "Chats", exact: true }).click();
  await expect(page.locator('[data-folder="Runbooks"]')).not.toHaveClass(/selected/);
  await expect(newChatButton(page)).not.toContainText(" in ");

  await newChatButton(page).click();
  await expect(page.locator('[data-folder="Runbooks"] .count')).toHaveText("1");
});

test("E12_C17 opening a chat selects the place of that chat", async ({ page }) => {
  await open(page);
  await page.locator('[data-folder="Runbooks"] .main-btn').click();
  await page.getByRole("button", { name: "Chats", exact: true }).click();
  await expect(newChatButton(page)).not.toContainText(" in ");

  await page.getByRole("button", { name: "Filed chat" }).click();
  await expect(newChatButton(page)).toContainText("New chat in Runbooks");

  await page.getByRole("button", { name: "Loose chat" }).click();
  await expect(newChatButton(page)).not.toContainText(" in ");
});

import { expect, type Page, test } from "@playwright/test";
import { chat, folder, installTauriMock, type MockChat, tag } from "./tauri-mock";

const inFolder = (id: string, title: string, folderId: string) =>
  ({ ...chat(id, title), folderId }) as MockChat;

async function open(page: Page) {
  await installTauriMock(page, {
    chats: [
      chat("c1", "Alpha plan"),
      chat("c2", "Beta notes"),
      chat("c3", "Gamma"),
      inFolder("c4", "Hidden one", "f1"),
    ],
    folders: [folder("f1", "Quarterly")],
    tags: [tag("t1", "Urgent"), tag("t2", "Work")],
    chatTags: [
      { chatId: "c1", tagId: "t1" },
      { chatId: "c1", tagId: "t2" },
      { chatId: "c2", tagId: "t1" },
      { chatId: "c3", tagId: "t2" },
    ],
  });
  await page.goto("/");
  await expect(page.locator("nav")).toBeVisible();
}

const titles = (page: Page) => page.locator(".chat-item .title");

test("E12_C12 the sidebar is filtered by tags and a chat must have all chosen tags", async ({
  page,
}) => {
  await open(page);
  await page.getByRole("button", { name: "Urgent", exact: true }).click();
  await expect(titles(page)).toHaveText(["Alpha plan", "Beta notes"]);

  await page.getByRole("button", { name: "Work", exact: true }).click();
  await expect(titles(page)).toHaveText(["Alpha plan"]);

  await page.getByRole("button", { name: "Urgent", exact: true }).click();
  await expect(titles(page)).toHaveText(["Alpha plan", "Gamma"]);
});

test("E12_C13 search finds a chat by its folder name and by its tag", async ({ page }) => {
  await open(page);
  await page.getByPlaceholder(/Search chats/).fill("quarter");
  await expect(titles(page)).toHaveText(["Hidden one"]);

  await page.getByPlaceholder(/Search chats/).fill("urgent");
  await expect(titles(page)).toHaveText(["Alpha plan", "Beta notes"]);

  await page.getByRole("button", { name: "Work", exact: true }).click();
  await expect(titles(page)).toHaveText(["Alpha plan"]);
});

test("E12_C14 a filter that matches nothing says so and Clear filter brings everything back", async ({
  page,
}) => {
  await open(page);
  await page.getByPlaceholder(/Search chats/).fill("zzzz");
  await expect(page.getByRole("status")).toContainText("No chats match");
  await page.getByRole("button", { name: "Clear filter" }).click();

  await expect(page.getByPlaceholder(/Search chats/)).toHaveValue("");
  await expect(page.getByText("No chats match")).toHaveCount(0);
  await expect(titles(page)).toHaveText(["Alpha plan", "Beta notes", "Gamma"]);

  await page.getByRole("button", { name: "Urgent", exact: true }).click();
  await page.getByRole("button", { name: "Work", exact: true }).click();
  await page.getByPlaceholder(/Search chats/).fill("Gamma");
  await expect(page.getByRole("status")).toContainText("No chats match");
  await page.getByRole("button", { name: "Clear filter" }).click();
  await expect(page.getByRole("button", { name: "Urgent", exact: true })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
});

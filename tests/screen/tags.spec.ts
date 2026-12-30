import { expect, type Page, test } from "@playwright/test";
import { chat, installTauriMock, tag } from "./tauri-mock";

async function open(page: Page, options: Parameters<typeof installTauriMock>[1]) {
  await installTauriMock(page, options);
  await page.goto("/");
  await expect(page.locator(".head")).toBeVisible();
}

test("E12_C10 a chat shows its tags in the sidebar and in its header", async ({ page }) => {
  await open(page, {
    chats: [chat("c1", "Tagged chat"), chat("c2", "Plain chat")],
    tags: [tag("t1", "Urgent", "#ff0000"), tag("t2", "Work")],
    chatTags: [
      { chatId: "c1", tagId: "t1" },
      { chatId: "c1", tagId: "t2" },
    ],
  });
  await expect(page.locator(".head").getByTestId("tag-chip")).toContainText(["Urgent", "Work"]);
  const row = page.locator(".chat-item").filter({ hasText: "Tagged chat" });
  await expect(row.getByRole("img", { name: "Tags: Urgent, Work" })).toBeVisible();
  await expect(
    page.locator(".chat-item").filter({ hasText: "Plain chat" }).locator(".tag-dots"),
  ).toHaveCount(0);
});

test("E12_C9 a tag is added from the header, made new and removed", async ({ page }) => {
  await open(page, { chats: [chat("c1", "My chat")], tags: [tag("t1", "Work")] });

  await page.getByRole("button", { name: "Add tag" }).click();
  await page.getByRole("dialog", { name: "Add tag" }).getByRole("button", { name: "Work" }).click();
  await expect(page.locator(".head").getByTestId("tag-chip")).toContainText(["Work"]);

  await page.getByRole("button", { name: "Add tag" }).click();
  await page.getByLabel("New tag name").fill("Fresh");
  await page.keyboard.press("Enter");
  await expect(page.locator(".head").getByTestId("tag-chip")).toContainText(["Work", "Fresh"]);

  // a name that exists (any case) is added, not made twice
  await page.getByRole("button", { name: "Remove tag Work" }).click();
  await page.getByRole("button", { name: "Add tag" }).click();
  await page.getByLabel("New tag name").fill("WORK");
  await page.keyboard.press("Enter");
  await expect(page.locator(".head").getByTestId("tag-chip")).toContainText(["Work", "Fresh"]);

  await page.getByRole("button", { name: "Remove tag Fresh" }).click();
  await expect(page.locator(".head").getByTestId("tag-chip")).toContainText(["Work"]);
});

test("E12_C9 the Tags list renames, recolours and deletes a tag from every chat", async ({
  page,
}) => {
  await open(page, {
    chats: [chat("c1", "One"), chat("c2", "Two")],
    tags: [tag("t1", "Work")],
    chatTags: [
      { chatId: "c1", tagId: "t1" },
      { chatId: "c2", tagId: "t1" },
    ],
  });
  await page.getByRole("button", { name: /Settings/ }).click();
  await page.getByRole("tab", { name: "Tags" }).click();
  await expect(page.getByTestId("tag-row")).toContainText("2 chats");

  await page.getByRole("button", { name: "Edit Work" }).click();
  await page.getByLabel("Name").fill("Job");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("tag-row")).toContainText("Job");
  await page.getByRole("button", { name: "Edit Job" }).click();
  await page.getByLabel("Colour").fill("#ff0000");
  await page.getByRole("button", { name: "Save" }).click();
  await page.getByRole("button", { name: "Edit Job" }).click();
  await expect(page.getByLabel("Colour")).toHaveValue("#ff0000");
  await page.getByRole("button", { name: "Cancel" }).click();

  await page.getByRole("button", { name: "Delete tag Job" }).click();
  await page.getByRole("button", { name: "Delete tag", exact: true }).click();
  await expect(page.getByTestId("tag-row")).toHaveCount(0);
  await page.getByRole("button", { name: /^One$/ }).click();
  await expect(page.locator(".head").getByTestId("tag-chip")).toHaveCount(0);
  await expect(page.locator(".tag-dots")).toHaveCount(0);
});

test("E12_C10 a tag name that is already taken is refused with the reason", async ({ page }) => {
  await open(page, { chats: [chat("c1", "My chat")], tags: [tag("t1", "Work")] });
  await page.getByRole("button", { name: /Settings/ }).click();
  await page.getByRole("tab", { name: "Tags" }).click();
  await page.getByRole("button", { name: "Add tag" }).click();
  await page.getByLabel("Name").fill("work");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("tag-form").getByRole("alert")).toContainText("already a tag");
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByTestId("tag-row")).toHaveCount(1);
});

test("E12_C11 tags survive a restart", async ({ page }) => {
  await open(page, {
    chats: [chat("c1", "My chat")],
    tags: [tag("t1", "Kept")],
    chatTags: [{ chatId: "c1", tagId: "t1" }],
  });
  await page.reload();
  await expect(page.locator(".head").getByTestId("tag-chip")).toContainText(["Kept"]);
});

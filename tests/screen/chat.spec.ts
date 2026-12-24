import { expect, test } from "@playwright/test";
import { chat, installTauriMock, message } from "./tauri-mock";

const longReply = Array.from({ length: 60 }, (_, index) => `line ${index} of a long answer\n\n`);

test("E02_C11 Cmd+N opens a new chat and leaves exactly one conversation area on the page", async ({
  page,
}) => {
  await installTauriMock(page, {
    chats: [chat("c1", "First chat")],
    messages: [message(1, "c1", "user", "hello"), message(2, "c1", "assistant", "hi there")],
  });
  await page.goto("/");
  await page.waitForSelector(".messages");

  // pressed while the first chat's messages may still be loading, as a fast user does
  await page.keyboard.press("Meta+n");

  await expect(page.locator(".chat-item.active .title")).toHaveText("New chat");
  await expect(page.locator(".messages")).toHaveCount(1);
  await expect(page.locator(".msg-item")).toHaveCount(0);
  await expect(page.getByText("What can I help with?")).toBeVisible();
});

test("E02_C11 the arrow keys move focus between the sidebar rows", async ({ page }) => {
  await installTauriMock(page, {
    chats: [chat("c1", "First chat"), chat("c2", "Second chat")],
  });
  await page.goto("/");
  const rows = page.locator("nav .main-btn");
  await expect(rows).toHaveCount(2);

  await page.keyboard.press("Meta+k");
  await expect(page.getByPlaceholder(/Search chats/)).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(rows.first()).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(rows.nth(1)).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(rows.first()).toBeFocused();
});

test("E02_C16 the view follows a streaming answer to the bottom", async ({ page }) => {
  await installTauriMock(page, {
    chats: [chat("c1", "First chat")],
    streamChunks: longReply,
    streamDelayMs: 15,
  });
  await page.goto("/");

  await page.getByPlaceholder(/Message/).fill("write a lot");
  await page.keyboard.press("Enter");

  await expect(page.getByText("line 59 of a long answer")).toBeInViewport({ timeout: 15_000 });
  const scroller = page.locator(".messages");
  const distanceFromBottom = await scroller.evaluate(
    (element) => element.scrollHeight - element.scrollTop - element.clientHeight,
  );
  expect(distanceFromBottom).toBeLessThan(60);
});

test("E02_C16 scrolling up during an answer stops the following", async ({ page }) => {
  await installTauriMock(page, {
    chats: [chat("c1", "First chat")],
    messages: Array.from({ length: 30 }, (_, index) =>
      message(index + 1, "c1", index % 2 ? "assistant" : "user", `earlier message ${index}`),
    ),
    streamChunks: longReply,
    streamDelayMs: 40,
  });
  await page.goto("/");
  await page.getByPlaceholder(/Message/).fill("write a lot");
  await page.keyboard.press("Enter");
  await expect(page.getByText("line 3 of a long answer")).toBeVisible();

  const scroller = page.locator(".messages");
  await scroller.hover();
  await page.mouse.wheel(0, -4000);
  await page.waitForTimeout(150);
  const before = await scroller.evaluate((element) => element.scrollTop);
  await page.waitForTimeout(800);
  const after = await scroller.evaluate((element) => element.scrollTop);

  expect(Math.abs(after - before)).toBeLessThan(5);
});

test("E02_C32 the model and project pickers sit under the message box, not in the header", async ({
  page,
}) => {
  await installTauriMock(page, { chats: [chat("c1", "First chat")] });
  await page.goto("/");

  await expect(page.locator(".composer").getByLabel("Model")).toBeVisible();
  await expect(page.locator(".composer").getByLabel("Move to project")).toBeVisible();
  await expect(page.locator(".head").getByLabel("Model")).toHaveCount(0);
  await expect(page.locator(".head").getByLabel("Move to project")).toHaveCount(0);
  await expect(page.locator(".head").getByLabel("Delete chat")).toBeVisible();
});

test("E02_C33 clicking the title renames the chat; Escape cancels; empty is refused", async ({
  page,
}) => {
  await installTauriMock(page, { chats: [chat("c1", "First chat")] });
  await page.goto("/");

  await page.getByTitle("Rename chat").click();
  await page.getByLabel("Chat title").fill("Trip plan");
  await page.keyboard.press("Enter");
  await expect(page.locator(".head h1")).toHaveText("Trip plan");
  await expect(page.locator(".chat-item.active .title")).toHaveText("Trip plan");

  await page.getByTitle("Rename chat").click();
  await page.getByLabel("Chat title").fill("Something else");
  await page.keyboard.press("Escape");
  await expect(page.locator(".head h1")).toHaveText("Trip plan");

  await page.getByTitle("Rename chat").click();
  await page.getByLabel("Chat title").fill("   ");
  await page.keyboard.press("Enter");
  await expect(page.locator(".head h1")).toHaveText("Trip plan");
});

test("E02_C34 the project picker shows five projects, searches the rest and offers No project", async ({
  page,
}) => {
  const names = ["Alpha", "Beta", "Gamma", "Delta", "Epsilon", "Zeta", "Research notes"];
  await installTauriMock(page, { chats: [chat("c1", "First chat")], projectNames: names });
  await page.goto("/");

  await page.getByLabel("Move to project").click();
  await expect(page.getByRole("listbox", { name: "Projects" }).getByRole("option")).toHaveCount(6); // No project + 5
  await expect(page.getByText("2 more, type to search")).toBeVisible();

  await page.getByLabel("Search projects").fill("research");
  await expect(page.getByRole("listbox", { name: "Projects" }).getByRole("option")).toHaveCount(1);
  await page
    .getByRole("listbox", { name: "Projects" })
    .getByRole("option", { name: "Research notes" })
    .click();
  await expect(page.getByLabel("Move to project")).toContainText("Research notes");

  await page.getByLabel("Move to project").click();
  await page
    .getByRole("listbox", { name: "Projects" })
    .getByRole("option", { name: "No project" })
    .click();
  await expect(page.getByLabel("Move to project")).toContainText("No project");
});

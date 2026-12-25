import { expect, test } from "@playwright/test";
import { chat, installTauriMock } from "./tauri-mock";

test("E13_C1 a chosen file shows as a chip with name and size and can be removed", async ({
  page,
}) => {
  await installTauriMock(page, { chats: [chat("c1", "Chat")] });
  await page.goto("/");
  await page.getByLabel("Choose files").setInputFiles({
    name: "notes.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("hello world"),
  });
  const chip = page.locator('[data-attachment="notes.txt"]');
  await expect(chip).toContainText("notes.txt");
  await expect(chip).toContainText("11 B");
  await page.getByRole("button", { name: "Remove notes.txt" }).click();
  await expect(chip).toHaveCount(0);
});

test("E13_C1 a dropped file attaches like a chosen one", async ({ page }) => {
  await installTauriMock(page, { chats: [chat("c1", "Chat")] });
  await page.goto("/");
  const transfer = await page.evaluateHandle(() => {
    const data = new DataTransfer();
    data.items.add(new File(["a,b\n1,2"], "table.csv", { type: "text/csv" }));
    return data;
  });
  await page.locator(".box").dispatchEvent("drop", { dataTransfer: transfer });
  await expect(page.locator('[data-attachment="table.csv"]')).toBeVisible();
});

test("E13_C3 a refused file shows its reason and the other file still attaches", async ({
  page,
}) => {
  await installTauriMock(page, { chats: [chat("c1", "Chat")] });
  await page.goto("/");
  await page.getByLabel("Choose files").setInputFiles([
    { name: "blob.bin", mimeType: "application/octet-stream", buffer: Buffer.from([0, 1, 2]) },
    { name: "ok.txt", mimeType: "text/plain", buffer: Buffer.from("fine") },
  ]);
  await expect(page.getByRole("alert")).toContainText(
    "blob.bin: this kind of file is not supported",
  );
  await expect(page.locator('[data-attachment="ok.txt"]')).toBeVisible();
});

test("E13_C17 a sent file travels with the message and shows on it", async ({ page }) => {
  await installTauriMock(page, { chats: [chat("c1", "Chat")], streamChunks: ["Read it."] });
  await page.goto("/");
  await page.getByLabel("Choose files").setInputFiles({
    name: "notes.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("quarterly numbers"),
  });
  await page.getByPlaceholder(/Message/).fill("summarise");
  await page.keyboard.press("Enter");
  // no local model: the dialog says only the rules checked the file; the user sends anyway
  const dialog = page.getByRole("dialog", { name: "Private values found" });
  await expect(dialog).toContainText("local model did not check");
  await expect(dialog.getByRole("button", { name: "Mask and send" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Send" }).click();
  await expect(page.locator('.msg.user [data-sent-file="notes.txt"]')).toBeVisible();
  // the waiting chip is gone and the request carried the text of the file
  await expect(page.locator(".composer [data-attachment]")).toHaveCount(0);
  const sent = await page.evaluate(() =>
    JSON.stringify((window as unknown as { __sentRequests: unknown }).__sentRequests),
  );
  expect(sent).toContain("[File: notes.txt]");
  expect(sent).toContain("quarterly numbers");
});

test("E14_C5 a private value in a file shows the dialog; values stay hidden until shown", async ({
  page,
}) => {
  await installTauriMock(page, { chats: [chat("c1", "Chat")], streamChunks: ["Read it."] });
  await page.goto("/");
  await page.getByLabel("Choose files").setInputFiles({
    name: "notes.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("mail dana@acme.example"),
  });
  await page.getByPlaceholder(/Message/).fill("summarise");
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Private values found" });
  await expect(dialog).toContainText("notes.txt");
  await expect(dialog).toContainText("EMAIL: 1");
  await expect(dialog.getByTestId("review-values")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Show values" }).click();
  await expect(dialog.getByTestId("review-values")).toContainText("dana@acme.example");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  // Cancel keeps the text and the file in the box
  await expect(page.getByPlaceholder(/Message/)).toHaveValue("summarise");
  await expect(page.locator('[data-attachment="notes.txt"]')).toBeVisible();
});

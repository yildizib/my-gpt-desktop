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

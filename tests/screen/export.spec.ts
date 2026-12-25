import { expect, test } from "@playwright/test";
import { chat, folder, installTauriMock } from "./tauri-mock";

const exported = (page: import("@playwright/test").Page) =>
  page.evaluate(() => (window as unknown as { __exports: unknown[] }).__exports);

test("E15_C8 export is in the menus of a chat, a folder and a project and in the chat header", async ({
  page,
}) => {
  await installTauriMock(page, {
    projectNames: ["Infra"],
    chats: [chat("c1", "Loose chat")],
    folders: [folder("f1", "Runbooks")],
  });
  await page.goto("/");
  await page.locator(".chat-item").filter({ hasText: "Loose chat" }).click({ button: "right" });
  await expect(page.getByRole("menuitem", { name: "Export…" })).toBeVisible();
  await page.keyboard.press("Escape");

  await page
    .locator('[data-folder="Runbooks"]')
    .getByRole("button", { name: /Folder menu/ })
    .click();
  await expect(page.getByRole("menuitem", { name: "Export…" })).toBeVisible();
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: /Project menu: Infra/ }).click();
  await expect(page.getByRole("menuitem", { name: "Export…" })).toBeVisible();
  await page.keyboard.press("Escape");

  await expect(page.getByRole("button", { name: "Export chat" })).toBeVisible();
});

test("E15_C9 masked is the default; raw needs a deliberate choice and shows a warning", async ({
  page,
}) => {
  await installTauriMock(page, {
    chats: [chat("c1", "Loose chat")],
    messages: [{ id: 1, chatId: "c1", role: "user", text: "mail dana@acme.example" }],
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Export chat" }).click();
  const dialog = page.getByRole("dialog", { name: "Export" });
  await expect(dialog.getByRole("radio", { name: /Masked/ })).toBeChecked();
  await expect(dialog.getByRole("alert")).toHaveCount(0);

  await dialog.getByRole("radio", { name: /Raw/ }).check();
  await expect(dialog.getByRole("alert")).toContainText(
    "real private values and the original files",
  );
  await expect(dialog.getByRole("button", { name: "Export", exact: true })).toBeDisabled();
  await dialog.getByLabel("I understand").check();
  await expect(dialog.getByRole("button", { name: "Export", exact: true })).toBeEnabled();

  // going back to masked drops the agreement
  await dialog.getByRole("radio", { name: /Masked/ }).check();
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Export", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  const written = JSON.stringify(await exported(page));
  expect(written).toContain("/tmp/test-export.md");
  expect(written).not.toContain("dana@acme.example");
  await expect(page.getByRole("status")).toContainText("Saved to /tmp/test-export.md");
});

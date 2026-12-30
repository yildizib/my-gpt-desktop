import { expect, test } from "@playwright/test";
import { chat, installTauriMock } from "./tauri-mock";

const sidebarChat = (page: import("@playwright/test").Page) =>
  page.getByRole("complementary", { name: "Chats and projects" }).getByText("First chat");

const dialog = (page: import("@playwright/test").Page) =>
  page.getByRole("dialog", { name: "Vault" });

test("E22_C8 the first start asks for a password and shows the recovery key once", async ({
  page,
}) => {
  await installTauriMock(page, { chats: [chat("c1", "First chat")], vault: { state: "none" } });
  await page.goto("/");
  await expect(dialog(page).getByText("Create your vault")).toBeVisible();
  await expect(sidebarChat(page)).toHaveCount(0);

  await dialog(page).getByLabel("Password", { exact: true }).fill("short");
  await dialog(page).getByLabel("Password again").fill("short");
  await dialog(page).getByRole("button", { name: "Create vault" }).click();
  await expect(dialog(page).getByRole("alert")).toContainText("at least 8");

  await dialog(page).getByLabel("Password", { exact: true }).fill("a long password");
  await dialog(page).getByLabel("Password again").fill("another one");
  await dialog(page).getByRole("button", { name: "Create vault" }).click();
  await expect(dialog(page).getByRole("alert")).toContainText("not the same");

  await dialog(page).getByLabel("Password again").fill("a long password");
  await dialog(page).getByRole("button", { name: "Create vault" }).click();
  await expect(page.getByTestId("recovery-key")).toHaveText("AAAA1111-BBBB2222-CCCC3333-DDDD4444");
  await expect(dialog(page).getByRole("button", { name: "Continue" })).toBeDisabled();
  await dialog(page).getByLabel("I have saved the recovery key").check();
  await dialog(page).getByRole("button", { name: "Continue" }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(sidebarChat(page)).toBeVisible();
});

test("E22_C8 a later start asks for the password or the recovery key", async ({ page }) => {
  await installTauriMock(page, {
    chats: [chat("c1", "First chat")],
    vault: { state: "locked", password: "right-password" },
  });
  await page.goto("/");
  await expect(dialog(page).getByText("Unlock your vault")).toBeVisible();
  await expect(sidebarChat(page)).toHaveCount(0);

  await dialog(page).getByLabel("Password").fill("wrong-password");
  await dialog(page).getByRole("button", { name: "Unlock" }).click();
  await expect(dialog(page).getByRole("alert")).toContainText("wrong password");

  await dialog(page).getByRole("button", { name: "Use the recovery key" }).click();
  await dialog(page).getByLabel("Recovery key").fill("AAAA1111-BBBB2222-CCCC3333-DDDD4444");
  await dialog(page).getByRole("button", { name: "Unlock" }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(sidebarChat(page)).toBeVisible();
});

test("E22_C9 a secret read that finds the vault locked shows the unlock screen", async ({
  page,
}) => {
  await installTauriMock(page, {
    chats: [chat("c1", "First chat")],
    vault: { state: "unlocked", password: "right-password" },
  });
  await page.goto("/");
  await expect(dialog(page)).toHaveCount(0);

  await page.evaluate(() => (window as unknown as { __lockVault: () => void }).__lockVault());
  await page.getByRole("button", { name: /Settings/ }).click();
  await page.getByRole("button", { name: "Add connection" }).click();
  await page.getByLabel("Kind").selectOption({ label: "OpenAI API key" });
  await page.getByLabel("API key").fill("sk-test");
  await page.getByRole("button", { name: "Save key" }).click();

  await expect(dialog(page).getByText("Unlock your vault")).toBeVisible();
  await dialog(page).getByLabel("Password").fill("right-password");
  await dialog(page).getByRole("button", { name: "Unlock" }).click();
  await expect(dialog(page)).toHaveCount(0);
});

test("E22_C10 a screen lock event brings back the unlock screen", async ({ page }) => {
  await installTauriMock(page, {
    chats: [chat("c1", "First chat")],
    vault: { state: "unlocked", password: "right-password" },
  });
  await page.goto("/");
  await expect(dialog(page)).toHaveCount(0);

  await page.evaluate(() =>
    (window as unknown as { __emitVaultLocked: () => void }).__emitVaultLocked(),
  );
  await expect(dialog(page).getByText("Unlock your vault")).toBeVisible();
  await dialog(page).getByLabel("Password").fill("right-password");
  await dialog(page).getByRole("button", { name: "Unlock" }).click();
  await expect(dialog(page)).toHaveCount(0);
});

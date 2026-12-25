import { expect, test } from "@playwright/test";
import { chat, installTauriMock } from "./tauri-mock";

test("E12_C26 with no model the picker and the composer say so and sending is off", async ({
  page,
}) => {
  await installTauriMock(page, { chats: [{ ...chat("c1", "Chat"), model: "" }], noModels: true });
  await page.goto("/");
  await expect(page.getByRole("button", { name: /No model available/ })).toBeVisible();
  await expect(page.getByLabel("Message")).toBeDisabled();
  await expect(page.getByRole("button", { name: /Send/ })).toBeDisabled();
  await page.getByRole("button", { name: /No model available/ }).click();
  await expect(
    page.getByRole("tab", { name: /Connections/i }).or(page.getByText("Connections").first()),
  ).toBeVisible();
});

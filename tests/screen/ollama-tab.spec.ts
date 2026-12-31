import { expect, type Page, test } from "@playwright/test";
import { chat, installTauriMock } from "./tauri-mock";

const SAVED = JSON.stringify({
  enabled: true,
  address: "http://127.0.0.1:11434",
  model: "llama3.2:3b",
  allowRemote: true,
  allowCloud: true,
  skill: "Mask every customer name.",
});

async function open(page: Page, saved?: string) {
  if (saved) await page.addInitScript((value) => localStorage.setItem("localModel", value), saved);
  await installTauriMock(page, {
    chats: [chat("c1", "First chat")],
    ollama: { running: true, models: ["llama3.2:3b", "gemma4:31b-cloud"] },
  });
  await page.goto("/");
  await page.getByRole("button", { name: /Settings/ }).click();
}

const tab = (page: Page) => page.getByRole("tab", { name: "Masking" });

test("E21_C22 the local model settings live in the Masking tab and nothing of them is in Providers", async ({
  page,
}) => {
  await open(page);
  const names = await page.getByRole("tab").allTextContents();
  expect(names).toEqual([
    "General",
    "Providers",
    "Masking",
    "Tools",
    "Tags",
    "Vault",
    "Appearance",
  ]);
  await expect(page.locator(".wrap")).not.toContainText("Mask with a local model");
  await expect(page.getByLabel("Ollama address")).toHaveCount(0);
  await tab(page).click();
  await expect(page.getByRole("heading", { name: "Mask with a local model" })).toBeVisible();
});

test("E21_C22 the groups Model, Permissions and Masking rule text come in this order, each with a border", async ({
  page,
}) => {
  await open(page, SAVED);
  await tab(page).click();
  const names = ["Model", "Permissions", "Masking rule text"];
  let top = -1;
  for (const name of names) {
    const group = page.getByRole("group", { name, exact: true });
    await expect(group).toBeVisible();
    expect(await group.evaluate((el) => getComputedStyle(el).borderTopWidth)).not.toBe("0px");
    const y = (await group.boundingBox())?.y ?? -1;
    expect(y).toBeGreaterThan(top);
    top = y;
  }
  const model = page.getByRole("group", { name: "Model", exact: true });
  await expect(model.getByLabel("Ollama model")).toBeVisible();
  await expect(model.getByRole("button", { name: "Test" })).toBeVisible();
  const permissions = page.getByRole("group", { name: "Permissions", exact: true });
  await expect(permissions.getByRole("checkbox")).toHaveCount(1);
  await expect(permissions).toContainText("Your text leaves this computer.");
  const rule = page.getByRole("group", { name: "Masking rule text", exact: true });
  await expect(rule.getByRole("textbox")).toBeVisible();
  await expect(rule.getByRole("button", { name: "Reset to default" })).toBeVisible();
});

test("E21_C23 E23_C8 every Ollama setting saved before the update is kept and works", async ({
  page,
}) => {
  await open(page, SAVED);
  await tab(page).click();
  await expect(page.getByLabel("Ollama model")).toHaveValue("llama3.2:3b");
  await expect(page.getByLabel(/Allow Ollama cloud models/)).toBeChecked();
  await expect(page.getByLabel("Masking rule text", { exact: true })).toHaveValue(
    "Mask every customer name.",
  );
  await page.getByRole("button", { name: "Test" }).click();
  await expect(page.getByRole("status")).toHaveText("Ollama answered using llama3.2:3b.");
  await page.getByRole("button", { name: "Reset to default" }).click();
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem("localModel") ?? "{}").skill),
  ).toBe("");
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem("localModel") ?? "{}").model),
  ).toBe("llama3.2:3b");
});

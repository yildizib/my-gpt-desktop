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

const tab = (page: Page) => page.getByRole("tab", { name: "Ollama" });

test("E21_C22 Ollama has its own tab and nothing of it is left in Connections", async ({
  page,
}) => {
  await open(page);
  const names = await page.getByRole("tab").allTextContents();
  expect(names).toEqual([
    "Connections",
    "Ollama",
    "Masking",
    "Tools",
    "Tags",
    "Vault",
    "Appearance",
  ]);
  await expect(page.getByRole("switch", { name: "Use a local model" })).toHaveCount(0);
  await expect(page.locator(".wrap")).not.toContainText("Local model");
  await expect(page.getByLabel("Ollama address")).toHaveCount(0);
  await tab(page).click();
  await expect(page.getByRole("switch", { name: "Use a local model" })).toBeVisible();
});

test("E21_C22 the groups Server, Model, Permissions and Masking rule text come in this order, each with a border", async ({
  page,
}) => {
  await open(page);
  await tab(page).click();
  await page.getByRole("switch", { name: "Use a local model" }).click();
  const names = ["Server", "Model", "Permissions", "Masking rule text"];
  let top = -1;
  for (const name of names) {
    const group = page.getByRole("group", { name, exact: true });
    await expect(group).toBeVisible();
    expect(await group.evaluate((el) => getComputedStyle(el).borderTopWidth)).not.toBe("0px");
    const y = (await group.boundingBox())?.y ?? -1;
    expect(y).toBeGreaterThan(top);
    top = y;
  }
  const server = page.getByRole("group", { name: "Server", exact: true });
  await expect(server.getByLabel("Ollama address")).toBeVisible();
  await expect(server.getByRole("button", { name: "Test" })).toBeVisible();
  await expect(
    page.getByRole("group", { name: "Model", exact: true }).getByLabel("Ollama model"),
  ).toBeVisible();
  const permissions = page.getByRole("group", { name: "Permissions", exact: true });
  await expect(permissions.getByRole("checkbox")).toHaveCount(2);
  await expect(permissions).toContainText("Your text leaves this computer.");
  await expect(permissions).toContainText("It will see your real text.");
  const rule = page.getByRole("group", { name: "Masking rule text", exact: true });
  await expect(rule.getByRole("textbox")).toBeVisible();
  await expect(rule.getByRole("button", { name: "Reset to default" })).toBeVisible();
});

test("E21_C23 every Ollama setting saved before the update is kept and works", async ({ page }) => {
  await open(page, SAVED);
  await tab(page).click();
  await expect(page.getByRole("switch", { name: "Use a local model" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(page.getByLabel("Ollama model")).toHaveValue("llama3.2:3b");
  await expect(page.getByLabel(/Allow Ollama cloud models/)).toBeChecked();
  await expect(page.getByLabel(/Allow a server on another computer/)).toBeChecked();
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

import { expect, type Page, test } from "@playwright/test";
import { chat, installTauriMock, type MockOptions } from "./tauri-mock";

async function open(page: Page, options: MockOptions = {}) {
  await installTauriMock(page, { chats: [chat("c1", "First chat")], ...options });
  await page.goto("/");
  await page.getByRole("button", { name: /Settings/ }).click();
  await page.getByRole("tab", { name: "Tools" }).click();
  await page.getByRole("tab", { name: "MCP servers" }).click();
}

const form = (page: Page) => page.getByTestId("mcp-server-form");
const rows = (page: Page) => page.getByTestId("mcp-server");
const savedServers = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem("mock.mcpServers") ?? "[]"));

async function fillProgram(page: Page, name = "files") {
  await page.getByRole("button", { name: "Add server" }).click();
  await form(page).getByLabel("Name").fill(name);
  await form(page).getByLabel("Command").fill("/usr/local/bin/files-mcp");
  await form(page).getByLabel("Arguments").fill("--root /tmp");
}

async function save(page: Page) {
  await form(page).getByRole("button", { name: "Save" }).click();
  await expect(form(page)).toHaveCount(0);
}

test("E20_C11 a saved server is one line with its facts, switch and last error", async ({
  page,
}) => {
  await open(page, { mcpErrors: { files: "The program ended early." } });
  await fillProgram(page);
  await save(page);
  await page.getByRole("button", { name: "Add server" }).click();
  await form(page).getByLabel("Kind").selectOption("http");
  await form(page).getByLabel("Name").fill("search");
  await form(page).getByLabel("Address").fill("https://mcp.example/api");
  await save(page);

  await page.reload();
  await page.getByRole("button", { name: /Settings/ }).click();
  await page.getByRole("tab", { name: "Tools" }).click();
  await page.getByRole("tab", { name: "MCP servers" }).click();

  await expect(rows(page)).toHaveCount(2);
  await expect(page.locator(".page input")).toHaveCount(0);
  const files = rows(page).first();
  await expect(files).toContainText("files");
  await expect(files).toContainText("Program");
  await expect(files).toContainText("/usr/local/bin/files-mcp --root /tmp");
  await expect(files).toContainText("Last connection failed: The program ended early.");
  await expect(rows(page).last()).toContainText("Web address");
  await expect(rows(page).last()).toContainText("https://mcp.example/api");
  await expect(rows(page).last()).not.toContainText("failed");

  await files.getByRole("switch").click();
  await expect(files.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  expect((await savedServers(page))[0].enabled).toBe(false);
});

test("E20_C12 the kind comes first and decides the fields, each with an example", async ({
  page,
}) => {
  await open(page);
  await page.getByRole("button", { name: "Add server" }).click();
  const first = form(page).locator("input, select").first();
  await expect(first).toHaveJSProperty("tagName", "SELECT");
  await expect(first.locator("option")).toHaveText(["Program on this computer", "Web address"]);
  await expect(form(page).getByRole("alert")).toHaveCount(0);

  await expect(form(page).getByLabel("Command")).toHaveAttribute("placeholder", /\//);
  await expect(form(page).getByLabel("Arguments")).toHaveAttribute("placeholder", /.+/);
  await expect(form(page).getByText("separated by spaces", { exact: false })).toBeVisible();
  await expect(form(page).getByLabel("Address")).toHaveCount(0);

  await form(page).getByLabel("Kind").selectOption("http");
  await expect(form(page).getByLabel("Address")).toHaveAttribute("placeholder", /^https:/);
  await expect(form(page).getByLabel("Command")).toHaveCount(0);
  await expect(form(page).getByLabel("Arguments")).toHaveCount(0);
});

test("E20_C13 Test works before saving and saves nothing", async ({ page }) => {
  await open(page, { mcpTools: ["read_file", "list_dir"] });
  await fillProgram(page);
  await form(page).getByRole("button", { name: "Test" }).click();
  await expect(form(page).getByTestId("mcp-test-result")).toContainText("read_file, list_dir");
  expect(await savedServers(page)).toEqual([]);
});

test("E20_C13 a failed Test shows the reason and saves nothing", async ({ page }) => {
  await open(page, { mcpTools: { error: "Could not start the program." } });
  await fillProgram(page);
  await form(page).getByRole("button", { name: "Test" }).click();
  await expect(form(page).getByRole("alert")).toContainText("Could not start the program.");
  expect(await savedServers(page)).toEqual([]);
});

test("E20_C14 Cancel, Back and the questions work as in the SSH form", async ({ page }) => {
  await open(page);
  await fillProgram(page);
  await form(page).getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByText("No servers yet", { exact: false })).toBeVisible();

  await fillProgram(page);
  await form(page).getByRole("button", { name: "Back" }).click();
  await page.getByRole("button", { name: "Keep editing" }).click();
  await expect(form(page).getByLabel("Arguments")).toHaveValue("--root /tmp");
  await save(page);

  // a rename keeps one server, and a name with spaces around it is still the same name
  await page.getByRole("button", { name: "Open server files" }).click();
  await form(page).getByLabel("Name").fill("documents");
  await save(page);
  await expect(rows(page)).toHaveCount(1);
  await fillProgram(page, " documents ");
  await expect(form(page).getByRole("alert")).toHaveText("Another server has this name.");
  await form(page).getByRole("button", { name: "Cancel" }).click();

  await page.getByRole("button", { name: "Open server documents" }).click();
  await form(page).getByRole("button", { name: "Delete" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete this server?" });
  await expect(dialog).toContainText("documents");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(form(page)).toBeVisible();
  await form(page).getByRole("button", { name: "Delete" }).click();
  await dialog.getByRole("button", { name: "Delete server" }).click();
  await expect(page.getByText("No servers yet", { exact: false })).toBeVisible();
  expect(await savedServers(page)).toEqual([]);
});

import { expect, test } from "@playwright/test";
import { chat, installTauriMock, type MockOptions } from "./tauri-mock";

async function open(page: import("@playwright/test").Page, options: MockOptions = {}) {
  await installTauriMock(page, { chats: [chat("c1", "First chat")], ...options });
  await page.goto("/");
  await page.getByRole("button", { name: /Settings/ }).click();
  await page.getByRole("tab", { name: "Tools" }).click();
}

async function addHost(page: import("@playwright/test").Page, name = "db1") {
  await page.getByRole("button", { name: "Add host" }).click();
  const card = page.getByTestId("ssh-host").last();
  await card.getByLabel("Name").fill(name);
  await card.getByLabel("Host", { exact: true }).fill("db1.example");
  await card.getByLabel("User").fill("ops");
  await card.getByRole("button", { name: "Save" }).click();
  return page.getByTestId("ssh-host").filter({ hasText: name });
}

test("E06_C23 the Tools tab replaces Plugins and has an SSH hosts and an MCP servers section, all empty", async ({
  page,
}) => {
  await open(page);

  await expect(page.getByRole("tab", { name: "Plugins" })).toHaveCount(0);
  await expect(page.getByText("SSH hosts", { exact: true })).toBeVisible();
  await expect(page.getByText("MCP servers", { exact: true })).toBeVisible();
  await expect(page.getByTestId("ssh-host")).toHaveCount(0);
  await expect(page.getByTestId("mcp-server")).toHaveCount(0);
});

test("E06_C24 an SSH host can be added, edited, switched and deleted", async ({ page }) => {
  await open(page);

  const host = await addHost(page);
  await expect(host.getByRole("switch")).toHaveAttribute("aria-checked", "true");
  await host.getByRole("switch").click();
  await expect(host.getByRole("switch")).toHaveAttribute("aria-checked", "false");

  await host.getByLabel("User").fill("admin");
  await host.getByRole("button", { name: "Save" }).click();
  await expect(host.getByLabel("User")).toHaveValue("admin");

  await host.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByTestId("ssh-host")).toHaveCount(0);
});

test("E06_C26 Test on an SSH host says what happened and an unknown key can be trusted", async ({
  page,
}) => {
  await open(page, {
    hostTest: { status: "unknown_key", message: "The host key is not known yet." },
  });
  const host = await addHost(page);

  await host.getByRole("button", { name: "Test" }).click();
  await expect(host.getByTestId("ssh-test-result")).toContainText("not known yet");

  await host.getByRole("button", { name: "Trust this host key" }).click();
  await expect(host.getByTestId("ssh-test-result")).toContainText("It works");
});

test("E06_C27 an MCP server can be added, edited, switched and deleted", async ({ page }) => {
  await open(page);

  await page.getByRole("button", { name: "Add server" }).click();
  const server = page.getByTestId("mcp-server");
  await server.getByLabel("Name").fill("files");
  await server.getByLabel("Command").fill("/usr/local/bin/files-mcp");
  await server.getByLabel("Arguments").fill("--root /tmp");
  await server.getByRole("button", { name: "Save" }).click();
  await expect(server.getByRole("switch")).toHaveAttribute("aria-checked", "true");

  await server.getByLabel("Kind").selectOption("http");
  await server.getByLabel("Address").fill("https://mcp.example/api");
  await server.getByRole("button", { name: "Save" }).click();
  await server.getByRole("switch").click();
  await expect(server.getByRole("switch")).toHaveAttribute("aria-checked", "false");

  await server.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByTestId("mcp-server")).toHaveCount(0);
});

test("E06_C28 Test on an MCP server lists its tools or shows why it failed", async ({ page }) => {
  await open(page, { mcpTools: ["read_file", "list_dir"] });
  await page.getByRole("button", { name: "Add server" }).click();
  const server = page.getByTestId("mcp-server");
  await server.getByLabel("Name").fill("files");
  await server.getByLabel("Command").fill("/usr/local/bin/files-mcp");

  await server.getByRole("button", { name: "Test" }).click();
  await expect(server.getByTestId("mcp-test-result")).toContainText("read_file, list_dir");
});

test("E06_C28 a failing MCP server shows the reason", async ({ page }) => {
  await open(page, { mcpTools: { error: "Could not start the program." } });
  await page.getByRole("button", { name: "Add server" }).click();
  const server = page.getByTestId("mcp-server");
  await server.getByLabel("Name").fill("files");
  await server.getByLabel("Command").fill("/nope");

  await server.getByRole("button", { name: "Test" }).click();
  await expect(server.getByTestId("mcp-test-result")).toContainText("Could not start");
});

test("E06_C29 an invalid entry shows the reason next to the field and cannot be saved", async ({
  page,
}) => {
  await open(page);

  await page.getByRole("button", { name: "Add host" }).click();
  const card = page.getByTestId("ssh-host");
  await card.getByLabel("Name").fill("db1");
  await card.getByLabel("Host", { exact: true }).fill("-oProxyCommand=x");
  await card.getByLabel("User").fill("ops");
  await card.getByLabel("Port").fill("70000");

  await expect(card.getByText("without spaces", { exact: false }).first()).toBeVisible();
  await expect(card.getByText("from 1 to 65535")).toBeVisible();
  await expect(card.getByRole("button", { name: "Save" })).toBeDisabled();
});

test("E06_C30 the hosts and servers are still there after a restart", async ({ page }) => {
  await open(page);
  await addHost(page);
  await page.getByRole("button", { name: "Add server" }).click();
  const server = page.getByTestId("mcp-server");
  await server.getByLabel("Name").fill("files");
  await server.getByLabel("Command").fill("/usr/local/bin/files-mcp");
  await server.getByRole("button", { name: "Save" }).click();

  await page.reload();
  await page.getByRole("button", { name: /Settings/ }).click();
  await page.getByRole("tab", { name: "Tools" }).click();

  await expect(page.getByTestId("ssh-host").filter({ hasText: "db1" })).toBeVisible();
  await expect(page.getByTestId("mcp-server").filter({ hasText: "files" })).toBeVisible();
});

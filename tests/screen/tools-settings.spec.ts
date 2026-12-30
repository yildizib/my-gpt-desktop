import { expect, test } from "@playwright/test";
import { chat, installTauriMock, type MockOptions } from "./tauri-mock";

async function open(page: import("@playwright/test").Page, options: MockOptions = {}) {
  await installTauriMock(page, { chats: [chat("c1", "First chat")], ...options });
  await page.goto("/");
  await page.getByRole("button", { name: /Settings/ }).click();
  await page.getByRole("tab", { name: "Tools" }).click();
}

async function openPart(
  page: import("@playwright/test").Page,
  name: "SSH hosts" | "MCP servers" | "Web access",
) {
  await page.getByRole("tab", { name }).click();
}

/** Opens a saved host from the list. */
async function openHost(page: import("@playwright/test").Page, name = "db1") {
  await page.getByRole("button", { name: `Open host ${name}` }).click();
  return page.getByTestId("ssh-host-form");
}

async function addHost(page: import("@playwright/test").Page, name = "db1") {
  await page.getByRole("button", { name: "Add host" }).click();
  const card = page.getByTestId("ssh-host-form");
  await card.getByLabel("Name").fill(name);
  await card.getByLabel("Host", { exact: true }).fill("db1.example");
  await card.getByLabel("User").fill("ops");
  await card.getByRole("button", { name: "Save", exact: true }).click();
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
  await openPart(page, "MCP servers");
  await expect(page.getByTestId("mcp-server")).toHaveCount(0);
});

test("E06_C24 an SSH host can be added, edited, switched and deleted", async ({ page }) => {
  await open(page);

  const host = await addHost(page);
  await expect(host.getByRole("switch")).toHaveAttribute("aria-checked", "true");
  await host.getByRole("switch").click();
  await expect(host.getByRole("switch")).toHaveAttribute("aria-checked", "false");

  let form = await openHost(page);
  await form.getByLabel("User").fill("admin");
  await form.getByRole("button", { name: "Save", exact: true }).click();
  form = await openHost(page);
  await expect(form.getByLabel("User")).toHaveValue("admin");

  await form.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Delete host" }).click();
  await expect(page.getByText("No hosts yet", { exact: false })).toBeVisible();
  await expect(page.getByTestId("ssh-host")).toHaveCount(0);
});

test("E06_C26 Test on an SSH host says what happened and an unknown key can be trusted", async ({
  page,
}) => {
  await open(page, {
    hostTest: { status: "unknown_key", message: "The host key is not known yet." },
  });
  await addHost(page);
  const host = await openHost(page);

  await host.getByRole("button", { name: "Test" }).click();
  await expect(host.getByTestId("ssh-test-result")).toContainText("not known yet");

  await host.getByRole("button", { name: "Trust this host key" }).click();
  await expect(host.getByTestId("ssh-test-result")).toContainText("It works");
});

test("E06_C32_C33 a host shows its number and how the chat addresses it", async ({ page }) => {
  await open(page);

  const first = await addHost(page, "db1");
  await expect(first).toContainText("#1 db1");
  await expect(await openHost(page, "db1")).toContainText("ssh #1");
  await page.getByRole("button", { name: "Back" }).click();
  const second = await addHost(page, "web1");
  await expect(second).toContainText("#2 web1");

  await (await openHost(page, "db1")).getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Delete host" }).click();
  await expect(page.getByRole("button", { name: "Open host db1" })).toHaveCount(0);
  const third = await addHost(page, "web2");
  await expect(third).toContainText("#3 web2");
});

test("E06_C35_C36 a password is saved apart from the host, never shown again and removable", async ({
  page,
}) => {
  await open(page);
  await page.getByRole("button", { name: "Add host" }).click();
  const card = page.getByTestId("ssh-host-form");
  await card.getByLabel("Name").fill("db1");
  await card.getByLabel("Host", { exact: true }).fill("db1.example");
  await card.getByLabel("User").fill("ops");
  await card.getByLabel("Login", { exact: true }).selectOption("password");
  await expect(card.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
  await card.getByLabel("Password").focus();
  await card.getByLabel("Password").blur();
  await expect(card.getByText("Enter the password.")).toBeVisible();
  await card.getByLabel("Password").fill("hunter2-secret");
  await card.getByRole("button", { name: "Save", exact: true }).click();

  const saved = await openHost(page);
  await expect(saved).toContainText("#1 db1");
  await expect(saved.getByLabel("Password")).toHaveValue("");
  await expect(saved.getByLabel("Password")).toHaveAttribute("placeholder", /keychain/);
  const hostsFile = await page.evaluate(() => localStorage.getItem("mock.sshHosts"));
  expect(hostsFile).not.toContain("hunter2-secret");

  await saved.getByRole("button", { name: "Remove saved secret" }).click();
  await expect(saved.getByLabel("Password")).not.toHaveAttribute("placeholder", /keychain/);
});

test("E06_C35 a key file login asks for the key path", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Add host" }).click();
  const card = page.getByTestId("ssh-host-form");
  await card.getByLabel("Name").fill("db1");
  await card.getByLabel("Host", { exact: true }).fill("db1.example");
  await card.getByLabel("User").fill("ops");
  await card.getByLabel("Login", { exact: true }).selectOption("key");
  await expect(card.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
  await card.getByLabel("Key file path").fill("/Users/me/.ssh/id_work");
  await expect(card.getByRole("button", { name: "Save", exact: true })).toBeEnabled();
});

test("E06_C38 deleting a host removes its saved secret", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Add host" }).click();
  const card = page.getByTestId("ssh-host-form");
  await card.getByLabel("Name").fill("db1");
  await card.getByLabel("Host", { exact: true }).fill("db1.example");
  await card.getByLabel("User").fill("ops");
  await card.getByLabel("Login", { exact: true }).selectOption("password");
  await card.getByLabel("Password").fill("pw");
  await card.getByRole("button", { name: "Save", exact: true }).click();
  await (await openHost(page)).getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Delete host" }).click();
  await expect(page.getByText("No hosts yet", { exact: false })).toBeVisible();

  const secrets = await page.evaluate(() => localStorage.getItem("mock.sshSecrets"));
  expect(JSON.parse(secrets ?? "{}")).toEqual({});
});

async function addGroup(page: import("@playwright/test").Page, name: string) {
  const groups = page.getByTestId("ssh-groups");
  if (!(await groups.isVisible())) {
    await page.getByRole("button", { name: "Manage groups" }).click();
  }
  await groups.getByLabel("New group name").fill(name);
  await groups.getByRole("button", { name: "Add group" }).click();
  await expect(groups.getByTestId("ssh-group-row").filter({ hasText: name })).toBeVisible();
}

test("E06_C42_C43 a group is added to the list and chosen from a combo box when adding a host", async ({
  page,
}) => {
  await open(page);
  await addGroup(page, "Production");

  await page.getByRole("button", { name: "Add host" }).click();
  const card = page.getByTestId("ssh-host-form");
  const options = await card.getByLabel("Group").locator("option").allTextContents();
  expect(options).toEqual(["Ungrouped", "Production"]);
  await expect(card.getByLabel("Group")).toHaveJSProperty("tagName", "SELECT");
});

test("E06_C39_C44 hosts are listed under their group and a group with hosts cannot be deleted", async ({
  page,
}) => {
  await open(page);
  await addGroup(page, "Production");
  await addGroup(page, "Spare");
  for (const [name, group] of [
    ["a", "Production"],
    ["b", ""],
  ] as const) {
    await page.getByRole("button", { name: "Add host" }).click();
    const card = page.getByTestId("ssh-host-form");
    await card.getByLabel("Name").fill(name);
    await card.getByLabel("Group").selectOption(group);
    await card.getByLabel("Host", { exact: true }).fill(`${name}.example`);
    await card.getByLabel("User").fill("ops");
    await card.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByTestId("ssh-host").filter({ hasText: `#` }).last()).toBeVisible();
  }

  const production = page.locator('[data-testid="ssh-group"][data-group="Production"]');
  await expect(production.getByTestId("ssh-host")).toHaveCount(1);
  const ungrouped = page.locator('[data-testid="ssh-group"][data-group="Ungrouped"]');
  await expect(ungrouped.getByTestId("ssh-host")).toHaveCount(1);

  const groups = page.getByTestId("ssh-groups");
  await expect(groups.getByRole("button", { name: "Delete group Production" })).toBeDisabled();
  await groups.getByRole("button", { name: "Delete group Spare" }).click();
  await expect(groups.getByTestId("ssh-group-row").filter({ hasText: "Spare" })).toHaveCount(0);
});

test("E06_C45 a group name that already exists is refused with the reason", async ({ page }) => {
  await open(page);
  await addGroup(page, "Production");

  const groups = page.getByTestId("ssh-groups");
  await groups.getByLabel("New group name").fill("Production");
  await groups.getByRole("button", { name: "Add group" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "already a group" })).toBeVisible();
});

test("E06_C40 the port field is narrow and starts at 22", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Add host" }).click();
  const port = page.getByTestId("ssh-host-form").getByLabel("Port");

  await expect(port).toHaveValue("22");
  const box = await port.boundingBox();
  expect(box?.width ?? 999).toBeLessThan(100);
});

test("E06_C27 an MCP server can be added, edited, switched and deleted", async ({ page }) => {
  await open(page);
  await openPart(page, "MCP servers");

  await page.getByRole("button", { name: "Add server" }).click();
  const form = page.getByTestId("mcp-server-form");
  const server = page.getByTestId("mcp-server");
  await form.getByLabel("Name").fill("files");
  await form.getByLabel("Command").fill("/usr/local/bin/files-mcp");
  await form.getByLabel("Arguments").fill("--root /tmp");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(server.getByRole("switch")).toHaveAttribute("aria-checked", "true");

  await page.getByRole("button", { name: "Open server files" }).click();
  await form.getByLabel("Kind").selectOption("http");
  await form.getByLabel("Address").fill("https://mcp.example/api");
  await form.getByRole("button", { name: "Save" }).click();
  await server.getByRole("switch").click();
  await expect(server.getByRole("switch")).toHaveAttribute("aria-checked", "false");

  await page.getByRole("button", { name: "Open server files" }).click();
  await form.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Delete server" }).click();
  await expect(page.getByText("No servers yet", { exact: false })).toBeVisible();
  await expect(page.getByTestId("mcp-server")).toHaveCount(0);
});

test("E06_C28 Test on an MCP server lists its tools or shows why it failed", async ({ page }) => {
  await open(page, { mcpTools: ["read_file", "list_dir"] });
  await openPart(page, "MCP servers");
  await page.getByRole("button", { name: "Add server" }).click();
  const server = page.getByTestId("mcp-server-form");
  await server.getByLabel("Name").fill("files");
  await server.getByLabel("Command").fill("/usr/local/bin/files-mcp");

  await server.getByRole("button", { name: "Test" }).click();
  await expect(server.getByTestId("mcp-test-result")).toContainText("read_file, list_dir");
});

test("E06_C28 a failing MCP server shows the reason", async ({ page }) => {
  await open(page, { mcpTools: { error: "Could not start the program." } });
  await openPart(page, "MCP servers");
  await page.getByRole("button", { name: "Add server" }).click();
  const server = page.getByTestId("mcp-server-form");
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
  const card = page.getByTestId("ssh-host-form");
  await card.getByLabel("Name").fill("db1");
  await card.getByLabel("Host", { exact: true }).fill("-oProxyCommand=x");
  await card.getByLabel("User").fill("ops");
  await card.getByLabel("Port").fill("70000");

  await expect(card.getByText("without spaces", { exact: false }).first()).toBeVisible();
  await expect(card.getByText("from 1 to 65535")).toBeVisible();
  await expect(card.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
});

test("E06_C30 the hosts and servers are still there after a restart", async ({ page }) => {
  await open(page);
  await addHost(page);
  await openPart(page, "MCP servers");
  await page.getByRole("button", { name: "Add server" }).click();
  const server = page.getByTestId("mcp-server-form");
  await server.getByLabel("Name").fill("files");
  await server.getByLabel("Command").fill("/usr/local/bin/files-mcp");
  await server.getByRole("button", { name: "Save" }).click();

  await page.reload();
  await page.getByRole("button", { name: /Settings/ }).click();
  await page.getByRole("tab", { name: "Tools" }).click();

  await expect(page.getByTestId("ssh-host").filter({ hasText: "db1" })).toBeVisible();
  await openPart(page, "MCP servers");
  await expect(page.getByTestId("mcp-server").filter({ hasText: "files" })).toBeVisible();
});

test("E18_C7 web access is off by default and the Tools tab turns it on and sets SearXNG", async ({
  page,
}) => {
  await open(page);
  await openPart(page, "Web access");
  const card = page.getByTestId("web-access");
  const toggle = card.getByRole("switch", { name: "Use web access" });
  await expect(toggle).toHaveAttribute("aria-checked", "false");

  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");

  await card.getByLabel("SearXNG address").fill("search.example");
  await card.getByRole("button", { name: "Save", exact: true }).click();
  await expect(card.getByRole("alert")).toContainText("must start with http");

  await card.getByLabel("SearXNG address").fill("http://localhost:8888/");
  await card.getByRole("button", { name: "Save", exact: true }).click();
  await expect(card.getByRole("status")).toHaveText("Saved.");

  await page.getByRole("tab", { name: "Masking" }).click();
  await page.getByRole("tab", { name: "Tools" }).click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await expect(card.getByLabel("SearXNG address")).toHaveValue("http://localhost:8888");
});

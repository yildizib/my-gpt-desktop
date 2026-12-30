import { expect, type Page, test } from "@playwright/test";
import { chat, installTauriMock, type MockOptions } from "./tauri-mock";

async function open(page: Page, options: MockOptions = {}) {
  await installTauriMock(page, { chats: [chat("c1", "First chat")], ...options });
  await page.goto("/");
  await page.getByRole("button", { name: /Settings/ }).click();
  await page.getByRole("tab", { name: "Tools" }).click();
}

const form = (page: Page) => page.getByTestId("ssh-host-form");
const rows = (page: Page) => page.getByTestId("ssh-host");
const leaveDialog = (page: Page) => page.getByRole("dialog", { name: "Discard your changes?" });

async function fillHost(page: Page, name = "db1", host = "db1.example") {
  await page.getByRole("button", { name: "Add host" }).click();
  await form(page).getByLabel("Name").fill(name);
  await form(page).getByLabel("Host", { exact: true }).fill(host);
  await form(page).getByLabel("User").fill("ops");
}

async function addHost(page: Page, name?: string, host?: string) {
  await fillHost(page, name, host);
  await form(page).getByRole("button", { name: "Save", exact: true }).click();
  await expect(form(page)).toHaveCount(0);
}

test("E20_C1 the Tools tab has three sub-tabs, shows one and remembers it", async ({ page }) => {
  await open(page);
  const subTabs = page.getByRole("tablist", { name: "Tools" });
  await expect(subTabs.getByRole("tab")).toHaveText(["SSH hosts", "MCP servers", "Web access"]);
  await expect(page.getByRole("button", { name: "Add host" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Add server" })).toHaveCount(0);
  await expect(page.getByTestId("web-access")).toHaveCount(0);

  await subTabs.getByRole("tab", { name: "MCP servers" }).click();
  await expect(page.getByRole("button", { name: "Add server" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Add host" })).toHaveCount(0);

  await page.getByRole("tab", { name: "Tags" }).click();
  await page.getByRole("tab", { name: "Tools" }).click();
  await expect(page.getByRole("button", { name: "Add server" })).toBeVisible();
});

test("E20_C2 a saved host is one line with its facts and a working switch", async ({ page }) => {
  await open(page);
  await addHost(page);
  const row = rows(page);
  await expect(row).toContainText("#1 db1");
  await expect(row).toContainText("ops@db1.example:22");
  await expect(page.locator(".page input")).toHaveCount(0);

  await row.getByRole("switch").click();
  await expect(row.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  await expect(form(page)).toHaveCount(0);
});

test("E20_C3 the form replaces the list, and Cancel changes nothing", async ({ page }) => {
  await open(page);
  await addHost(page);
  await addHost(page, "web1", "web1.example");
  const add = await page.getByRole("button", { name: "Add host" }).boundingBox();
  const first = await rows(page).first().boundingBox();
  expect(add?.y ?? 999).toBeLessThan(first?.y ?? 0);

  await page.getByRole("button", { name: "Open host db1" }).click();
  await expect(rows(page)).toHaveCount(0);
  await expect(form(page).getByLabel("Name")).toHaveValue("db1");
  await form(page).getByLabel("User").fill("root");
  await form(page).getByRole("button", { name: "Cancel" }).click();

  await expect(leaveDialog(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).first()).toContainText("ops@db1.example:22");
});

test("E20_C4 the form has two parts, only the chosen login's fields and no early problems", async ({
  page,
}) => {
  await open(page);
  await page.getByRole("button", { name: "Add host" }).click();
  await expect(form(page).getByRole("group", { name: "Connection" })).toBeVisible();
  await expect(form(page).getByRole("group", { name: "Login" })).toBeVisible();
  await expect(form(page).getByRole("alert")).toHaveCount(0);
  await expect(form(page).getByRole("button", { name: "Save", exact: true })).toBeDisabled();

  const keyPath = form(page).getByLabel("Key file path");
  await expect(keyPath).toHaveCount(0);
  await expect(form(page).getByLabel("Password")).toHaveCount(0);
  await form(page).getByLabel("Login", { exact: true }).selectOption("key");
  await expect(keyPath).toBeVisible();
  await expect(form(page).getByLabel("Key passphrase")).toBeVisible();
  await form(page).getByLabel("Login", { exact: true }).selectOption("password");
  await expect(keyPath).toHaveCount(0);
  await expect(form(page).getByLabel("Password")).toBeVisible();

  await form(page).getByLabel("Name").focus();
  await form(page).getByLabel("User").focus();
  await expect(form(page).getByRole("alert")).toHaveText("Give the host a name.");
});

test("E20_C5 Save and test saves once, stays in the form and shows the result", async ({
  page,
}) => {
  await open(page);
  await fillHost(page);
  await form(page).getByRole("button", { name: "Save and test" }).click();
  await expect(form(page).getByTestId("ssh-test-result")).toContainText("It works");

  await form(page).getByRole("button", { name: "Test", exact: true }).click();
  await expect(form(page).getByTestId("ssh-test-result")).toContainText("It works");
  await form(page).getByLabel("User").fill("root");
  await form(page).getByRole("button", { name: "Save and test" }).click();
  await expect(form(page).getByTestId("ssh-test-result")).toContainText("It works");

  await form(page).getByRole("button", { name: "Back" }).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText("root@db1.example:22");
});

test("E20_C6 a password that could not be saved keeps the form and is saved on the next try", async ({
  page,
}) => {
  await open(page, { secretFailsOnce: true });
  await fillHost(page);
  await form(page).getByLabel("Login", { exact: true }).selectOption("password");
  await form(page).getByLabel("Password").fill("hunter2-secret");
  await form(page).getByRole("button", { name: "Save", exact: true }).click();

  await expect(form(page).getByRole("alert")).toContainText("The keychain is locked.");
  await expect(form(page).getByLabel("Password")).toHaveValue("hunter2-secret");

  await form(page).getByRole("button", { name: "Save", exact: true }).click();
  await expect(rows(page)).toHaveCount(1);
  const secrets = await page.evaluate(() => localStorage.getItem("mock.sshSecrets"));
  expect(JSON.parse(secrets ?? "{}")).toEqual({ "1": "hunter2-secret" });
});

test("E20_C7 every way out asks first, keeps the text or goes on", async ({ page }) => {
  await open(page);
  await fillHost(page);
  const ways: [string, () => Promise<void>][] = [
    ["Back", () => form(page).getByRole("button", { name: "Back" }).click()],
    ["sub-tab", () => page.getByRole("tab", { name: "MCP servers" }).click()],
    ["settings tab", () => page.getByRole("tab", { name: "Tags" }).click()],
    ["chat", () => page.getByRole("button", { name: /First chat/ }).click()],
    ["Cmd+N", () => page.keyboard.press("ControlOrMeta+n")],
  ];
  for (const [name, leave] of ways) {
    await leave();
    await expect(leaveDialog(page), name).toBeVisible();
    await page.getByRole("button", { name: "Keep editing" }).click();
    await expect(leaveDialog(page), name).toHaveCount(0);
    await expect(form(page).getByLabel("Name"), name).toHaveValue("db1");
  }

  await page.getByRole("tab", { name: "MCP servers" }).click();
  await page.getByRole("button", { name: "Discard changes" }).click();
  await expect(page.getByRole("button", { name: "Add server" })).toBeVisible();

  // the discarded form no longer holds anything back
  await page.getByRole("tab", { name: "SSH hosts" }).click();
  await expect(leaveDialog(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Add host" }).click();
  await form(page).getByRole("button", { name: "Back" }).click();
  await expect(page.getByRole("button", { name: "Add host" })).toBeVisible();
});

test("E20_C7 Escape keeps the form open", async ({ page }) => {
  await open(page);
  await fillHost(page);
  await form(page).getByRole("button", { name: "Back" }).click();
  await page.keyboard.press("Escape");
  await expect(leaveDialog(page)).toHaveCount(0);
  await expect(form(page).getByLabel("Name")).toHaveValue("db1");
});

test("E20_C8 deleting a host asks first and names it", async ({ page }) => {
  await open(page);
  await fillHost(page);
  await form(page).getByLabel("Login", { exact: true }).selectOption("password");
  await form(page).getByLabel("Password").fill("pw");
  await form(page).getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: "Open host db1" }).click();

  await form(page).getByRole("button", { name: "Delete" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete this host?" });
  await expect(dialog).toContainText("#1 db1");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  const secrets = await page.evaluate(() => localStorage.getItem("mock.sshSecrets"));
  expect(JSON.parse(secrets ?? "{}")).toEqual({ "1": "pw" });

  await form(page).getByRole("button", { name: "Delete" }).click();
  await dialog.getByRole("button", { name: "Delete host" }).click();
  await expect(page.getByText("No hosts yet", { exact: false })).toBeVisible();
});

test("E20_C9 groups are behind Manage groups", async ({ page }) => {
  await open(page);
  await expect(page.getByTestId("ssh-groups")).toHaveCount(0);
  await page.getByRole("button", { name: "Manage groups" }).click();
  await page.getByLabel("New group name").fill("Production");
  await page.getByRole("button", { name: "Add group" }).click();
  await expect(page.getByTestId("ssh-group-row")).toContainText("Production");
  await page.getByRole("button", { name: "Manage groups" }).click();
  await expect(page.getByTestId("ssh-groups")).toHaveCount(0);
});

test("E20_C10 a long name or address is shortened and the switch stays visible", async ({
  page,
}) => {
  await page.setViewportSize({ width: 900, height: 700 });
  await open(page);
  await addHost(page, "n".repeat(120), `${"long-host-".repeat(20)}.example`);
  const list = await page.getByTestId("ssh-group").boundingBox();
  const toggle = await rows(page).getByRole("switch").boundingBox();
  expect((toggle?.x ?? 9999) + (toggle?.width ?? 0)).toBeLessThanOrEqual(
    (list?.x ?? 0) + (list?.width ?? 0),
  );
  expect((list?.x ?? 0) + (list?.width ?? 9999)).toBeLessThanOrEqual(900);
  const scrolls = await page
    .locator(".page")
    .evaluate((element) => element.scrollWidth > element.clientWidth);
  expect(scrolls).toBe(false);
});

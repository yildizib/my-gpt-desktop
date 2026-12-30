import { expect, test } from "@playwright/test";
import { DEFAULT_RULES } from "../../src/lifecycle/default-rules";
import { chat, installTauriMock } from "./tauri-mock";

async function openMasking(page: import("@playwright/test").Page) {
  await installTauriMock(page, {
    chats: [chat("c1", "First chat")],
    streamChunks: ["ok"],
    streamDelayMs: 5,
  });
  await page.goto("/");
  await page.getByRole("button", { name: /Settings/ }).click();
  await page.getByRole("tab", { name: "Masking" }).click();
}

type Page = import("@playwright/test").Page;

async function editRule(page: Page, index = 0) {
  await page.getByTestId("rule").nth(index).getByRole("button", { name: "Edit" }).click();
  return page.getByTestId("rule-form");
}

async function deleteEmailRule(page: Page) {
  await page.getByRole("button", { name: "Delete Email address" }).click();
  await page.getByRole("button", { name: "Delete rule", exact: true }).click();
}

async function addProjectRule(page: Page) {
  await page.getByRole("button", { name: "Add rule" }).click();
  const added = page.getByTestId("rule-form");
  await added.getByLabel("Rule name").fill("Project");
  await added.getByLabel("Placeholder kind").fill("PROJECT");
  await added.getByLabel("Pattern").fill("Mavi Kartal");
  await expect(added.getByRole("alert")).toHaveCount(0);
  await added.getByRole("button", { name: "Save" }).click();
}

test("E09_C8 the Masking tab lists the rules with name, kind, pattern and a switch", async ({
  page,
}) => {
  await openMasking(page);
  await expect(page.getByTestId("rule")).toHaveCount(DEFAULT_RULES.length);
  await expect(page.getByTestId("rule").first().getByRole("switch")).toHaveAttribute(
    "aria-checked",
    "true",
  );
  const first = await editRule(page);
  await expect(first.getByLabel("Rule name")).toHaveValue("Email address");
  await expect(first.getByLabel("Placeholder kind")).toHaveValue("EMAIL");
  await expect(first.getByLabel("Pattern")).toHaveValue(/@/);
});

test("E09_C9 a rule can be added, edited and deleted, also a default one", async ({ page }) => {
  await openMasking(page);
  await addProjectRule(page);
  await expect(page.getByTestId("rule").first()).toContainText("Mavi Kartal");

  await deleteEmailRule(page);
  await expect(page.getByTestId("rule")).toHaveCount(DEFAULT_RULES.length);
  await expect(page.getByRole("button", { name: "Edit Email address" })).toHaveCount(0);
  const project = await editRule(page);
  await expect(project.getByLabel("Rule name")).toHaveValue("Project");
  await project.getByLabel("Pattern").fill("Kara Kartal");
  await project.getByRole("button", { name: "Save" }).click();
  await expect(page.getByTestId("rule").first()).toContainText("Kara Kartal");
});

test("E09_C10 an invalid pattern or kind shows the reason and is not saved", async ({ page }) => {
  await openMasking(page);
  const first = await editRule(page);
  await first.getByLabel("Pattern").fill("(");
  await expect(first.getByRole("alert")).toContainText("not a valid expression");
  await first.getByLabel("Placeholder kind").fill("email");
  await expect(first.getByRole("alert").filter({ hasText: "capital letters" })).toBeVisible();
  await expect(first.getByRole("button", { name: "Save" })).toBeDisabled();

  await page.reload();
  await page.getByRole("button", { name: /Settings/ }).click();
  await page.getByRole("tab", { name: "Masking" }).click();
  await expect((await editRule(page)).getByLabel("Pattern")).toHaveValue(/@/);
});

test("E09_C11 Restore defaults brings back the default rules", async ({ page }) => {
  await openMasking(page);
  await deleteEmailRule(page);
  await addProjectRule(page);
  await expect(page.getByTestId("rule")).toHaveCount(DEFAULT_RULES.length);

  await page.getByRole("button", { name: "Restore defaults" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Restore defaults" }).click();
  await expect(page.getByTestId("rule")).toHaveCount(DEFAULT_RULES.length);
  await expect((await editRule(page)).getByLabel("Rule name")).toHaveValue("Email address");
});

test("E09_C12 the Try it box shows what a sample becomes with the current rules", async ({
  page,
}) => {
  await openMasking(page);
  await page.getByLabel("Sample text").fill("ask dana@acme.example about Mavi Kartal");
  await expect(page.getByTestId("rule-preview")).toHaveText("ask <EMAIL_1> about Mavi Kartal");

  await addProjectRule(page);
  await expect(page.getByTestId("rule-preview")).toHaveText("ask <EMAIL_1> about <PROJECT_1>");
});

test("E09_C13 a rule added in Settings is restored after a restart and masks the next message", async ({
  page,
}) => {
  await openMasking(page);
  await addProjectRule(page);

  await page.reload();
  await page.getByRole("button", { name: /Settings/ }).click();
  await page.getByRole("tab", { name: "Masking" }).click();
  await expect(page.getByTestId("rule")).toHaveCount(DEFAULT_RULES.length + 1);

  await page.getByRole("button", { name: /First chat/ }).click();
  await page.getByPlaceholder(/Message/).fill("status of Mavi Kartal please");
  await page.keyboard.press("Enter");
  await expect(page.locator(".msg.assistant .txt")).toContainText("ok");
  const sent = await page.evaluate(() =>
    JSON.stringify((window as never as { __sentRequests: unknown[] }).__sentRequests),
  );
  expect(sent).toContain("<PROJECT_1>");
  expect(sent).not.toContain("Mavi Kartal");
});

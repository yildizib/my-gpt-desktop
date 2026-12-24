import { expect, test } from "@playwright/test";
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

test("E09_C8 the Masking tab lists the rules with name, kind, pattern and a switch", async ({
  page,
}) => {
  await openMasking(page);
  await expect(page.getByTestId("rule")).toHaveCount(3);
  const first = page.getByTestId("rule").first();
  await expect(first.getByLabel("Rule name")).toHaveValue("Email address");
  await expect(first.getByLabel("Placeholder kind")).toHaveValue("EMAIL");
  await expect(first.getByLabel("Pattern")).toHaveValue(/@/);
  await expect(first.getByRole("switch")).toHaveAttribute("aria-checked", "true");
});

test("E09_C9 a rule can be added, edited and deleted, also a default one", async ({ page }) => {
  await openMasking(page);
  await page.getByRole("button", { name: "Add rule" }).click();
  const added = page.getByTestId("rule").nth(3);
  await added.getByLabel("Rule name").fill("Project");
  await added.getByLabel("Placeholder kind").fill("PROJECT");
  await added.getByLabel("Pattern").fill("Mavi Kartal");
  await expect(added.getByRole("alert")).toHaveCount(0);

  await page.getByTestId("rule").first().getByRole("button", { name: "Delete rule" }).click();
  await expect(page.getByTestId("rule")).toHaveCount(3);
  await expect(page.getByTestId("rule").first().getByLabel("Rule name")).toHaveValue(
    "IPv4 address",
  );
});

test("E09_C10 an invalid pattern or kind shows the reason and is not saved", async ({ page }) => {
  await openMasking(page);
  const first = page.getByTestId("rule").first();
  await first.getByLabel("Pattern").fill("(");
  await expect(first.getByRole("alert")).toContainText("not a valid expression");
  await first.getByLabel("Placeholder kind").fill("email");
  await expect(first.getByRole("alert")).toContainText("capital letters");

  await page.reload();
  await page.getByRole("button", { name: /Settings/ }).click();
  await page.getByRole("tab", { name: "Masking" }).click();
  await expect(page.getByTestId("rule").first().getByLabel("Pattern")).toHaveValue(/@/);
});

test("E09_C11 Restore defaults brings back the three default rules", async ({ page }) => {
  await openMasking(page);
  await page.getByTestId("rule").first().getByRole("button", { name: "Delete rule" }).click();
  await page.getByRole("button", { name: "Add rule" }).click();
  await expect(page.getByTestId("rule")).toHaveCount(3);

  await page.getByRole("button", { name: "Restore defaults" }).click();
  await expect(page.getByTestId("rule")).toHaveCount(3);
  await expect(page.getByTestId("rule").first().getByLabel("Rule name")).toHaveValue(
    "Email address",
  );
});

test("E09_C12 the Try it box shows what a sample becomes with the current rules", async ({
  page,
}) => {
  await openMasking(page);
  await page.getByLabel("Sample text").fill("ask dana@acme.example about Mavi Kartal");
  await expect(page.getByTestId("rule-preview")).toHaveText("ask <EMAIL_1> about Mavi Kartal");

  await page.getByRole("button", { name: "Add rule" }).click();
  const added = page.getByTestId("rule").nth(3);
  await added.getByLabel("Rule name").fill("Project");
  await added.getByLabel("Placeholder kind").fill("PROJECT");
  await added.getByLabel("Pattern").fill("Mavi Kartal");
  await expect(page.getByTestId("rule-preview")).toHaveText("ask <EMAIL_1> about <PROJECT_1>");
});

test("E09_C13 a rule added in Settings is restored after a restart and masks the next message", async ({
  page,
}) => {
  await openMasking(page);
  await page.getByRole("button", { name: "Add rule" }).click();
  const added = page.getByTestId("rule").nth(3);
  await added.getByLabel("Rule name").fill("Project");
  await added.getByLabel("Placeholder kind").fill("PROJECT");
  await added.getByLabel("Pattern").fill("Mavi Kartal");

  await page.reload();
  await page.getByRole("button", { name: /Settings/ }).click();
  await page.getByRole("tab", { name: "Masking" }).click();
  await expect(page.getByTestId("rule")).toHaveCount(4);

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

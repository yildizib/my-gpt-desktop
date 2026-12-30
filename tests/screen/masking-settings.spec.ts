import { expect, type Page, test } from "@playwright/test";
import { DEFAULT_RULES } from "../../src/lifecycle/default-rules";
import { chat, installTauriMock } from "./tauri-mock";

async function open(page: Page, saved?: unknown[]) {
  await installTauriMock(page, { chats: [chat("c1", "First chat")] });
  if (saved) {
    await page.addInitScript(
      ([rules, known]) => {
        localStorage.setItem("maskingRules", JSON.stringify(rules));
        localStorage.setItem("maskingRulesKnown", JSON.stringify(known));
      },
      [saved, DEFAULT_RULES.map((rule) => rule.id)] as const,
    );
  }
  await page.goto("/");
  await page.getByRole("button", { name: /Settings/ }).click();
  await page.getByRole("tab", { name: "Masking" }).click();
}

const ALL = DEFAULT_RULES.length;
const form = (page: Page) => page.getByTestId("rule-form");
const rows = (page: Page) => page.getByTestId("rule");
const storedRules = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem("maskingRules") ?? "null"));

async function fillRule(page: Page) {
  await page.getByRole("button", { name: "Add rule" }).click();
  await form(page).getByLabel("Rule name").fill("Project");
  await form(page).getByLabel("Placeholder kind").fill("PROJECT");
  await form(page).getByLabel("Pattern").fill("Mavi Kartal");
}

test("E20_C15 the test is on top, then Add rule, then one line per rule", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 800 });
  const pattern = `(?:${"long-pattern|".repeat(30)}end)`;
  await open(page, [
    { id: "a", name: "Email address", kind: "EMAIL", pattern: "[a-z]+@[a-z.]+", enabled: true },
    { id: "b", name: "Long one", kind: "LONG", pattern, enabled: false },
  ]);
  const top = async (locator: ReturnType<Page["locator"]>) => (await locator.boundingBox())?.y ?? 0;
  const tester = await top(page.getByLabel("Sample text"));
  const add = await top(page.getByRole("button", { name: "Add rule" }));
  const list = await top(rows(page).first());
  expect(tester).toBeLessThan(add);
  expect(add).toBeLessThan(list);

  const first = rows(page).first();
  await expect(first).toContainText("Email address");
  await expect(first).toContainText("<EMAIL_1>");
  await expect(first).toContainText("[a-z]+@[a-z.]+");
  await expect(first.getByRole("button", { name: "Edit" })).toBeVisible();
  await expect(first.getByRole("button", { name: "Delete" })).toBeVisible();

  const long = rows(page).last().getByTestId("rule-pattern");
  const cut = await long.evaluate((element) => ({
    shortened: element.scrollWidth > element.clientWidth,
    dots: getComputedStyle(element).textOverflow,
  }));
  expect(cut).toEqual({ shortened: true, dots: "ellipsis" });
  await expect(long).toHaveAttribute("title", pattern);
  const button = await rows(page).last().getByRole("button", { name: "Delete" }).boundingBox();
  expect((button?.x ?? 9999) + (button?.width ?? 0)).toBeLessThanOrEqual(900);

  await rows(page).last().getByRole("switch").click();
  await expect(rows(page).last().getByRole("switch")).toHaveAttribute("aria-checked", "true");
});

test("E20_C16 the form shows what this rule does to a sample while typing", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Add rule" }).click();
  await form(page).getByLabel("Sample text").fill("Mavi Kartal for dana@acme.example");
  const preview = form(page).getByTestId("rule-preview");

  await form(page).getByLabel("Pattern").fill("Kartal");
  await expect(preview).toHaveText("Mavi <VALUE_1> for dana@acme.example");
  await form(page).getByLabel("Placeholder kind").fill("PROJECT");
  await expect(preview).toHaveText("Mavi <PROJECT_1> for dana@acme.example");
  await form(page).getByLabel("Pattern").fill("Serce");
  await expect(preview).toHaveText("Nothing in the sample matches this pattern.");
  await form(page).getByLabel("Pattern").fill("(");
  await expect(preview).toHaveText("Correct the pattern to see the result.");
});

test("E20_C17 a rule is saved only by Save, and problems are under their field", async ({
  page,
}) => {
  await open(page);
  await fillRule(page);
  expect(await storedRules(page)).toBeNull();
  await form(page).getByRole("button", { name: "Cancel" }).click();
  await expect(rows(page)).toHaveCount(ALL);
  expect(await storedRules(page)).toBeNull();

  await fillRule(page);
  await form(page).getByLabel("Placeholder kind").fill("project");
  await form(page).getByLabel("Pattern").fill("(");
  await expect(form(page).getByRole("alert")).toHaveCount(2);
  const field = (label: string) =>
    form(page)
      .locator(".form-field", { has: page.getByLabel(label) })
      .getByRole("alert");
  await expect(field("Placeholder kind")).toContainText("capital letters");
  await expect(field("Pattern")).toContainText("not a valid expression");
  await expect(form(page).getByRole("button", { name: "Save" })).toBeDisabled();

  await form(page).getByLabel("Placeholder kind").fill("PROJECT");
  await form(page).getByLabel("Pattern").fill("Mavi Kartal");
  await form(page).getByRole("button", { name: "Save" }).click();
  await expect(rows(page)).toHaveCount(ALL + 1);
  expect(await storedRules(page)).toHaveLength(ALL + 1);
});

test("E20_C18 a saved rule that cannot be used is marked and Edit shows why", async ({ page }) => {
  await open(page, [{ id: "a", name: "Broken", kind: "X", pattern: "(", enabled: true }]);
  await expect(rows(page)).toContainText("Not used");
  await rows(page).getByRole("button", { name: "Edit" }).click();
  await expect(form(page).getByRole("alert")).toContainText("not a valid expression");
});

test("E20_C19 Delete, Restore defaults and leaving with changes ask first", async ({ page }) => {
  await open(page);
  await rows(page).first().getByRole("button", { name: "Delete" }).click();
  const deleting = page.getByRole("dialog", { name: "Delete this rule?" });
  await expect(deleting).toContainText("Email address");
  await deleting.getByRole("button", { name: "Cancel" }).click();
  await expect(rows(page)).toHaveCount(ALL);
  await rows(page).first().getByRole("button", { name: "Delete" }).click();
  await deleting.getByRole("button", { name: "Delete rule" }).click();
  await expect(rows(page)).toHaveCount(ALL - 1);

  await page.getByRole("button", { name: "Restore defaults" }).click();
  const restoring = page.getByRole("dialog", { name: "Restore the default rules?" });
  await restoring.getByRole("button", { name: "Cancel" }).click();
  await expect(rows(page)).toHaveCount(ALL - 1);
  await page.getByRole("button", { name: "Restore defaults" }).click();
  await restoring.getByRole("button", { name: "Restore defaults" }).click();
  await expect(rows(page)).toHaveCount(ALL);

  await fillRule(page);
  await form(page).getByRole("button", { name: "Back" }).click();
  await page.getByRole("button", { name: "Keep editing" }).click();
  await expect(form(page).getByLabel("Pattern")).toHaveValue("Mavi Kartal");
  await page.getByRole("tab", { name: "Tools" }).click();
  await page.getByRole("button", { name: "Discard changes" }).click();
  await expect(page.getByRole("button", { name: "Add host" })).toBeVisible();
});

test("E20_C20 the test above the list uses every saved rule that is switched on", async ({
  page,
}) => {
  await open(page);
  await page.getByLabel("Sample text").fill("dana@acme.example at 10.2.3.4");
  const preview = page.getByTestId("rule-preview");
  await expect(preview).toHaveText("<EMAIL_1> at <IP_1>");
  await page.getByRole("switch", { name: "Use rule Email address" }).click();
  await expect(preview).toHaveText("dana@acme.example at <IP_1>");
});

test("E20_C15 the sample text is readable in the dark theme", async ({ page }) => {
  await open(page);
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
  const color = await page
    .getByText("What the model would receive")
    .evaluate((element) => getComputedStyle(element).color);
  await expect(page.getByLabel("Sample text")).toHaveCSS("color", color);
});

test("E20_C31 the rules are shown in groups, with the user's own at the top", async ({ page }) => {
  await open(page);
  const groups = page.locator(".rule-group");
  await expect(groups).toHaveText([
    /^Personal/,
    /^Finance/,
    /^Business/,
    /^Messages/,
    /^Passwords and keys/,
    /^Engineering/,
  ]);
  const finance = page.getByRole("region", { name: "Finance" });
  await expect(finance).toContainText("IBAN");
  await expect(
    finance.getByRole("switch", { name: "Use rule Amount (TL, USD, EUR, GBP, AED)" }),
  ).toHaveAttribute("aria-checked", "false");

  await fillRule(page);
  await form(page).getByRole("button", { name: "Save" }).click();
  await expect(groups.first()).toHaveText(/^My rules/);
  await expect(rows(page).first()).toContainText("Mavi Kartal");
});

test("E20_C30 rules saved with v0.2.3 stay and the new defaults join them", async ({ page }) => {
  await installTauriMock(page, { chats: [chat("c1", "First chat")] });
  await page.addInitScript(() =>
    localStorage.setItem(
      "maskingRules",
      JSON.stringify([
        { id: "email", name: "Email address", kind: "EMAIL", pattern: "x@y", enabled: false },
        { id: "u1", name: "Mine", kind: "MINE", pattern: "abc", enabled: true },
      ]),
    ),
  );
  await page.goto("/");
  await page.getByRole("button", { name: /Settings/ }).click();
  await page.getByRole("tab", { name: "Masking" }).click();
  await expect(rows(page).first()).toContainText("Mine");
  await expect(rows(page).filter({ hasText: "x@y" })).toHaveCount(1);
  await page.getByLabel("Sample text").fill("0532 123 45 67, 34 ABC 123, abc");
  await expect(page.getByTestId("rule-preview")).toHaveText("<PHONE_1>, <PLATE_1>, <MINE_1>");
});

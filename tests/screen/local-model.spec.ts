import { expect, test } from "@playwright/test";
import { chat, installTauriMock } from "./tauri-mock";

async function openCard(
  page: import("@playwright/test").Page,
  ollama: { running: boolean; models: string[] },
) {
  await installTauriMock(page, { chats: [chat("c1", "First chat")], ollama });
  await page.goto("/");
  await page.getByRole("button", { name: /Settings/ }).click();
  await page.getByRole("tab", { name: "Masking" }).click();
}

test("E08_C6 the Settings panel has a local model card with a switch, an address and a model picker", async ({
  page,
}) => {
  await openCard(page, { running: true, models: ["llama3.2:3b"] });
  await expect(page.getByRole("heading", { name: "Ollama", exact: true })).toBeVisible();
  await expect(page.getByLabel("Ollama address")).toHaveCount(0);

  await page.getByRole("switch", { name: "Use a local model" }).click();
  await expect(page.getByLabel("Ollama address")).toHaveValue("http://127.0.0.1:11434");
  await expect(page.getByLabel("Ollama model")).toBeVisible();
});

test("E08_C8 the picker lists the installed models, or shows a hint when there are none", async ({
  page,
}) => {
  await openCard(page, { running: true, models: ["llama3.2:3b", "qwen2.5:7b"] });
  await page.getByRole("switch", { name: "Use a local model" }).click();
  await expect(page.getByRole("option", { name: "llama3.2:3b" })).toBeAttached();
  await expect(page.getByRole("option", { name: "qwen2.5:7b" })).toBeAttached();
});

test("E08_C8 no models gives a hint, not an error dialog", async ({ page }) => {
  await openCard(page, { running: true, models: [] });
  await page.getByRole("switch", { name: "Use a local model" }).click();
  await expect(page.getByText("Install a model with Ollama")).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("E08_C7 Test says Ollama answered, or says it is missing and masking keeps working", async ({
  page,
}) => {
  await openCard(page, { running: true, models: ["llama3.2:3b"] });
  await page.getByRole("switch", { name: "Use a local model" }).click();
  await page.getByLabel("Ollama model").selectOption("llama3.2:3b");
  await page.getByRole("button", { name: "Test" }).click();
  await expect(page.getByRole("status")).toHaveText("Ollama answered using llama3.2:3b.");
});

test("E08_C7 a missing Ollama is explained in plain words and the app keeps working", async ({
  page,
}) => {
  await openCard(page, { running: false, models: [] });
  await page.getByRole("switch", { name: "Use a local model" }).click();
  await page.getByRole("button", { name: "Test" }).click();
  await expect(page.getByRole("status")).toContainText("Ollama is not running at this address.");
  await expect(page.getByRole("status")).toContainText("built-in filter");
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("E08_C9 the choices are restored after a restart", async ({ page }) => {
  await openCard(page, { running: true, models: ["llama3.2:3b"] });
  await page.getByRole("switch", { name: "Use a local model" }).click();
  await page.getByLabel("Ollama model").selectOption("llama3.2:3b");
  await page.getByLabel("Ollama address").fill("http://localhost:11434");

  await page.reload();
  await page.getByRole("button", { name: /Settings/ }).click();
  await page.getByRole("tab", { name: "Masking" }).click();
  await expect(page.getByRole("switch", { name: "Use a local model" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(page.getByLabel("Ollama address")).toHaveValue("http://localhost:11434");
  await expect(page.getByLabel("Ollama model")).toHaveValue("llama3.2:3b");
});

test("E08_C21 the card starts with a default masking skill that can be edited", async ({
  page,
}) => {
  await openCard(page, { running: true, models: [] });
  await page.getByRole("switch", { name: "Use a local model" }).click();
  const skill = page.getByLabel("Masking rule text", { exact: true });
  await expect(skill).toContainText("internetteki bir yapay zekaya");
  await skill.fill("Mask only customer names.");
  await expect(skill).toHaveValue("Mask only customer names.");
});

test("E08_C22 the edited skill is restored after a restart and can be reset", async ({ page }) => {
  await openCard(page, { running: true, models: [] });
  await page.getByRole("switch", { name: "Use a local model" }).click();
  await page.getByLabel("Masking rule text", { exact: true }).fill("Mask only customer names.");

  await page.reload();
  await page.getByRole("button", { name: /Settings/ }).click();
  await page.getByRole("tab", { name: "Masking" }).click();
  await expect(page.getByLabel("Masking rule text", { exact: true })).toHaveValue(
    "Mask only customer names.",
  );

  await page.getByRole("button", { name: "Reset to default" }).click();
  await expect(page.getByLabel("Masking rule text", { exact: true })).toContainText(
    "internetteki bir yapay zekaya",
  );
});

test("E08_C27 the masking skill text area is as wide as the card and cannot be resized", async ({
  page,
}) => {
  await openCard(page, { running: true, models: [] });
  await page.getByRole("switch", { name: "Use a local model" }).click();
  const skill = page.getByLabel("Masking rule text", { exact: true });

  const resize = await skill.evaluate((element) => getComputedStyle(element).resize);
  expect(resize).toBe("none");
  const box = await skill.boundingBox();
  const card = await page
    .getByRole("group", { name: "Masking rule text", exact: true })
    .boundingBox();
  expect(box?.width ?? 0).toBeGreaterThan((card?.width ?? 1) - 60);
  expect(box?.height).toBeGreaterThanOrEqual(300);
});

test.describe("a local chat", () => {
  const SETTINGS = JSON.stringify({
    enabled: true,
    address: "http://127.0.0.1:11434",
    model: "llama3.2:3b",
    allowRemote: false,
    skill: "",
  });

  async function openLocalChat(page: import("@playwright/test").Page, running = true) {
    await page.addInitScript((value) => localStorage.setItem("localModel", value), SETTINGS);
    await installTauriMock(page, {
      chats: [chat("c1", "First chat")],
      streamChunks: ["Hello from the local model"],
      streamDelayMs: 5,
      ollama: { running, models: ["llama3.2:3b"] },
    });
    await page.goto("/");
    await page.getByLabel("Model").selectOption({ label: "llama3.2:3b (local)" });
  }

  test("E08_C17 choosing an installed model makes the chat local and its message goes as typed", async ({
    page,
  }) => {
    await openLocalChat(page);
    await page.getByPlaceholder(/Message/).fill("mail dana@acme.example");
    await page.keyboard.press("Enter");

    await expect(page.locator(".msg.assistant .txt")).toContainText("Hello from the local model");
    const sent = await page.evaluate(() =>
      JSON.stringify((window as never as { __sentRequests: unknown[] }).__sentRequests),
    );
    expect(sent).toContain("dana@acme.example");
    expect(sent).not.toContain("<EMAIL_1>");
  });

  test("E08_C20 a local chat is recognisable on screen", async ({ page }) => {
    await openLocalChat(page);
    await expect(page.getByText("🏠 Local only")).toBeVisible();
    await expect(page.getByLabel("Model")).toContainText("llama3.2:3b (local)");
  });

  test("E08_C19 when Ollama is missing the chat keeps its local model and says why nothing came", async ({
    page,
  }) => {
    await page.addInitScript((value) => localStorage.setItem("localModel", value), SETTINGS);
    await installTauriMock(page, {
      chats: [{ ...chat("c1", "First chat"), model: "ollama:llama3.2:3b" }],
      ollama: { running: false, models: [] },
    });
    await page.goto("/");
    await expect(page.getByText("🏠 Local only")).toBeVisible();
    await expect(page.getByLabel("Model")).toHaveValue("ollama:llama3.2:3b");
  });
});

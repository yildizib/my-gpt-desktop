import { expect, test } from "@playwright/test";
import { chat, installTauriMock } from "./tauri-mock";

async function send(page: import("@playwright/test").Page, text: string) {
  await page.getByPlaceholder(/Message/).fill(text);
  await page.keyboard.press("Enter");
}

test.beforeEach(async ({ page }) => {
  await installTauriMock(page, {
    chats: [chat("c1", "First chat")],
    streamChunks: ["I wrote to <EMA", "IL_1> ", "as asked."],
    streamDelayMs: 5,
  });
  await page.goto("/");
});

test("E03_C20 masked values are highlighted and the message shows a masked-count badge", async ({
  page,
}) => {
  await send(page, "mail dana@acme.example about 10.2.3.4 and 10.2.3.4 again");

  await expect(page.locator(".msg.user mark.mk")).toHaveCount(3);
  await expect(page.locator(".msg.user mark.mk").first()).toHaveText("dana@acme.example");
  await expect(
    page.locator(".msg.user").getByRole("button", { name: /masked \(2\)/ }),
  ).toBeVisible();
});

test("E03_C18 the model receives placeholders and the answer shows the real value again", async ({
  page,
}) => {
  await send(page, "mail dana@acme.example please");

  await expect(page.locator(".msg.assistant .txt")).toContainText(
    "I wrote to dana@acme.example as asked.",
  );
  const sent = await page.evaluate(() =>
    JSON.stringify((window as never as { __sentRequests: unknown[] }).__sentRequests),
  );
  expect(sent).toContain("<EMAIL_1>");
  expect(sent).not.toContain("dana@acme.example");
});

test("E03_C21 the panel shows the screen text, the sent text and the placeholder table", async ({
  page,
}) => {
  await send(page, "mail dana@acme.example please");
  await page
    .getByRole("button", { name: /what the model saw/ })
    .first()
    .click();

  const panel = page.getByRole("dialog", { name: "What the model saw" });
  await expect(panel.getByTestId("screen-text")).toHaveText("mail dana@acme.example please");
  await expect(panel.getByTestId("sent-text")).toHaveText("mail <EMAIL_1> please");
  await expect(panel.getByRole("cell", { name: "<EMAIL_1>" })).toBeVisible();
  await expect(panel.getByTestId("real-value")).toHaveText("dana@acme.example");
});

test("E03_C22 Hide real values blurs the values in the table", async ({ page }) => {
  await send(page, "mail dana@acme.example please");
  await page
    .getByRole("button", { name: /what the model saw/ })
    .first()
    .click();
  const value = page.getByTestId("real-value");

  await expect(value).not.toHaveClass(/blur/);
  await page.getByRole("switch", { name: "Hide real values" }).click();
  await expect(value).toHaveClass(/blur/);
});

test("E03_C23 turning masking off sends messages as typed and shows the warning line", async ({
  page,
}) => {
  await expect(page.getByText("sensitive values are masked before sending")).toBeVisible();
  await page.getByRole("switch", { name: "Toggle masking" }).click();
  await expect(page.getByText("messages are sent as typed")).toBeVisible();

  await send(page, "mail dana@acme.example please");
  await expect(page.locator(".msg.assistant .txt")).toContainText("as asked.");
  const sent = await page.evaluate(() =>
    JSON.stringify((window as never as { __sentRequests: unknown[] }).__sentRequests),
  );
  expect(sent).toContain("dana@acme.example");
  expect(sent).not.toContain("<EMAIL_1>");
});

const LOCAL_MODEL_ON = JSON.stringify({
  enabled: true,
  address: "http://127.0.0.1:11434",
  model: "llama3.2:3b",
  allowRemote: false,
  skill: "",
});

test.describe("with a local model", () => {
  test("E08_C11 what the local model finds is masked, highlighted, explained and restored in the answer", async ({
    page,
  }) => {
    await page.addInitScript((value) => localStorage.setItem("localModel", value), LOCAL_MODEL_ON);
    await installTauriMock(page, {
      chats: [chat("c1", "First chat")],
      streamChunks: ["I will tell <NAME_1> about <EMAIL_1>."],
      streamDelayMs: 5,
      ollama: {
        running: true,
        models: ["llama3.2:3b"],
        answer: '[{"text":"Dana Reyes","kind":"NAME"}]',
      },
    });
    await page.goto("/");
    await send(page, "mail dana@acme.example and tell Dana Reyes");

    const sent = await page.evaluate(() =>
      JSON.stringify((window as never as { __sentRequests: unknown[] }).__sentRequests),
    );
    expect(sent).toContain("<NAME_1>");
    expect(sent).toContain("<EMAIL_1>");
    expect(sent).not.toContain("Dana Reyes");
    expect(sent).not.toContain("dana@acme.example");

    await expect(page.locator(".msg.user mark.mk")).toHaveCount(2);
    await expect(
      page.locator(".msg.user").getByRole("button", { name: /masked \(2\)/ }),
    ).toBeVisible();
    await expect(page.locator(".msg.assistant .txt")).toContainText(
      "I will tell Dana Reyes about dana@acme.example.",
    );

    await page
      .getByRole("button", { name: /what the model saw/ })
      .first()
      .click();
    const panel = page.getByRole("dialog", { name: "What the model saw" });
    await expect(panel.getByTestId("sent-text")).toHaveText("mail <EMAIL_1> and tell <NAME_1>");
    await expect(panel.getByRole("cell", { name: "<NAME_1>" })).toBeVisible();
  });

  test("E08_C15 the panel lists a value the local model added, with its kind", async ({ page }) => {
    await page.addInitScript((value) => localStorage.setItem("localModel", value), LOCAL_MODEL_ON);
    await installTauriMock(page, {
      chats: [chat("c1", "First chat")],
      streamChunks: ["ok"],
      streamDelayMs: 5,
      ollama: {
        running: true,
        models: ["llama3.2:3b"],
        answer: '[{"text":"Dana Reyes","kind":"NAME"}]',
      },
    });
    await page.goto("/");
    await send(page, "tell Dana Reyes");
    await page
      .locator(".msg.user")
      .getByRole("button", { name: /what the model saw/ })
      .click();

    const panel = page.getByRole("dialog", { name: "What the model saw" });
    await expect(panel.getByRole("cell", { name: "<NAME_1>" })).toBeVisible();
    await expect(panel.getByTestId("real-value")).toHaveText("Dana Reyes");
    await expect(panel.getByRole("cell", { name: "name", exact: true })).toBeVisible();
  });

  test("E08_C13 with Ollama missing the message is masked by the code filter and no error appears", async ({
    page,
  }) => {
    await page.addInitScript((value) => localStorage.setItem("localModel", value), LOCAL_MODEL_ON);
    await installTauriMock(page, {
      chats: [chat("c1", "First chat")],
      streamChunks: ["done"],
      streamDelayMs: 5,
      ollama: { running: false, models: [] },
    });
    await page.goto("/");
    await send(page, "mail dana@acme.example and tell Dana Reyes");

    await expect(page.locator(".msg.assistant .txt")).toContainText("done");
    const sent = await page.evaluate(() =>
      JSON.stringify((window as never as { __sentRequests: unknown[] }).__sentRequests),
    );
    expect(sent).toContain("<EMAIL_1>");
    expect(sent).toContain("Dana Reyes");
    await expect(page.getByRole("alert")).toHaveCount(0);
  });
});

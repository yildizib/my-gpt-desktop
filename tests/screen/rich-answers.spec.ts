import { expect, type Page, test } from "@playwright/test";
import { chat, installTauriMock, message } from "./tauri-mock";

const fence = (language: string, body: string) => `\`\`\`${language}\n${body}\n\`\`\``;

async function open(page: Page, text: string, extra: Parameters<typeof installTauriMock>[1] = {}) {
  await installTauriMock(page, {
    chats: [chat("c1", "First chat")],
    messages: [message(1, "c1", "user", "show me"), message(2, "c1", "assistant", text)],
    ...extra,
  });
  await page.goto("/");
}

const answer = (page: Page) => page.locator(".msg.assistant .txt");

test("E10_C1_E10_C6 code is highlighted with its language and an unknown language is plain code", async ({
  page,
}) => {
  await open(page, `${fence("js", "const answer = 42;")}\n\n${fence("nosuchlang", "plain words")}`);

  const blocks = answer(page).getByTestId("block");
  await expect(blocks.first().locator(".block-label")).toHaveText("js");
  await expect(blocks.first().locator(".hljs-keyword")).toHaveText("const");
  await expect(blocks.nth(1).locator(".hljs-keyword")).toHaveCount(0);
  await expect(blocks.nth(1)).toContainText("plain words");
});

test("E10_C2 Copy puts exactly the code on the clipboard and says it copied", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page, fence("py", "print('a')\nprint('b')"));

  const block = answer(page).getByTestId("block");
  await block.getByRole("button", { name: "Copy" }).click();

  await expect(block.getByRole("button", { name: "Copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("print('a')\nprint('b')");
});

test("E10_C3 quotes, tables, task lists and inline code render and a link does not navigate the app", async ({
  page,
}) => {
  await open(
    page,
    "> a quote\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n- [x] done\n\nuse `npm run` or [the docs](https://example.com/docs)",
  );

  await expect(answer(page).locator("blockquote")).toHaveText("a quote");
  await expect(answer(page).locator("table td").first()).toHaveText("1");
  await expect(answer(page).locator('input[type="checkbox"]')).toBeChecked();
  await expect(answer(page).locator(":not(pre) > code")).toHaveText("npm run");
  const before = page.url();
  await answer(page).getByRole("link", { name: "the docs" }).click();
  expect(page.url()).toBe(before);
});

test("E10_C4 a long code line scrolls inside its block and does not widen the message", async ({
  page,
}) => {
  await open(page, fence("sh", `echo ${"x".repeat(400)}`));

  const pre = answer(page).locator("pre.block-code");
  const overflows = await pre.evaluate((el) => el.scrollWidth > el.clientWidth);
  expect(overflows).toBe(true);
  const message = await answer(page).boundingBox();
  const code = await pre.boundingBox();
  expect((code?.width ?? 9999) <= (message?.width ?? 0) + 1).toBe(true);
});

test("E10_C5_E10_C17_E10_C28 a block still being streamed shows code only and is drawn when complete", async ({
  page,
}) => {
  await open(page, "", {
    messages: [message(1, "c1", "user", "draw")],
    streamChunks: ["Here:\n\n```mermaid\ngraph TD\n", "  A-->B\n", "```\n\ndone"],
    streamDelayMs: 150,
  });
  await page.getByPlaceholder(/Message/).fill("draw it");
  await page.keyboard.press("Enter");

  await expect(answer(page).getByTestId("block").first()).toHaveAttribute("data-mode", "code");
  await expect(answer(page).getByTestId("diagram")).toBeVisible({ timeout: 10000 });
  await expect(answer(page).getByTestId("block").first()).toHaveAttribute("data-mode", "preview");
});

test("E10_C8_E10_C9_E10_C30 inline and block formulas render and a block formula has the Code and Preview switch", async ({
  page,
}) => {
  await open(page, "Inline $x^2$ and a block:\n\n$$\n\\frac{a}{b} = c\n$$");

  await expect(answer(page).locator("span.katex").first()).toBeVisible();
  const block = answer(page).getByTestId("block");
  await expect(block).toHaveAttribute("data-mode", "preview");
  await expect(block.locator(".katex-display")).toBeVisible();
  await block.getByRole("button", { name: "Code", exact: true }).click();
  await expect(block).toContainText("\\frac{a}{b} = c");
  await block.getByRole("button", { name: "Preview" }).click();
  await expect(block.locator(".katex-display")).toBeVisible();
});

test("E10_C10 invalid LaTeX is shown as its source and the rest of the answer is fine", async ({
  page,
}) => {
  await open(page, "Bad $\\frac{1$ but this text stays.");

  await expect(answer(page).getByTestId("math-error")).toContainText("\\frac{1");
  await expect(answer(page)).toContainText("but this text stays.");
});

test("E10_C11 a price is not a formula", async ({ page }) => {
  await open(page, "It costs $5 and then $6 more.");

  await expect(answer(page)).toContainText("It costs $5 and then $6 more.");
  await expect(answer(page).locator(".katex")).toHaveCount(0);
});

test("E10_C31 a latex code block is typeset with the same switch", async ({ page }) => {
  await open(page, fence("latex", "E = mc^2"));

  const block = answer(page).getByTestId("block");
  await expect(block.locator(".katex")).toBeVisible();
  await expect(block.getByRole("button", { name: "Code", exact: true })).toBeVisible();
});

test("E10_C13 nothing is fetched from the network", async ({ page }) => {
  const outside: string[] = [];
  page.on("request", (request) => {
    const url = request.url();
    if (
      !url.startsWith("http://localhost") &&
      !url.startsWith("http://127.0.0.1") &&
      !url.startsWith("data:") &&
      !url.startsWith("blob:") &&
      url !== "about:srcdoc"
    ) {
      outside.push(url);
    }
  });
  await open(page, "$$x^2$$\n\n```mermaid\ngraph TD\n A-->B\n```");
  await expect(answer(page).getByTestId("diagram")).toBeVisible({ timeout: 10000 });

  expect(outside).toEqual([]);
});

test("E10_C15_E10_C18 a mermaid block has the switch, draws a diagram first and follows the theme", async ({
  page,
}) => {
  await open(page, fence("mermaid", "graph TD\n  A[Start] --> B[End]"));

  const block = answer(page).getByTestId("block");
  await expect(block.getByTestId("diagram")).toBeVisible({ timeout: 10000 });
  await expect(block.getByTestId("diagram")).toContainText("Start");
  const light = await block.getByTestId("diagram").innerHTML();
  await block.getByRole("button", { name: "Code", exact: true }).click();
  await expect(block).toContainText("A[Start] --> B[End]");
  await block.getByRole("button", { name: "Preview" }).click();
  await page.evaluate(() => {
    document.documentElement.dataset.theme = "dark";
  });
  await expect(block.getByTestId("diagram")).toBeVisible({ timeout: 10000 });
  await expect.poll(async () => block.getByTestId("diagram").innerHTML()).not.toBe(light);
});

test("E10_C16 an invalid diagram is shown as code with the reason", async ({ page }) => {
  await open(page, `${fence("mermaid", "this is not a diagram ???")}\n\nstill here`);

  await expect(answer(page).getByTestId("diagram-error")).toContainText("could not be drawn", {
    timeout: 10000,
  });
  await expect(answer(page)).toContainText("still here");
});

test("E10_C22_E10_C23_E10_C24 an html block previews in a sandboxed frame that loads nothing", async ({
  page,
}) => {
  const html =
    '<h1 id="t">Hello</h1><script>document.title="ran"</script><img src="https://example.com/x.png"><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">';
  await open(page, fence("html", html));

  const block = answer(page).getByTestId("block");
  await expect(block).toHaveAttribute("data-mode", "preview");
  const frame = block.locator("iframe");
  const sandbox = (await frame.getAttribute("sandbox")) ?? "";
  expect(sandbox).not.toContain("allow-scripts");
  expect(sandbox).not.toContain("allow-popups");
  expect(sandbox).not.toContain("allow-forms");
  expect(sandbox).not.toContain("allow-top-navigation");
  expect(await frame.getAttribute("srcdoc")).toContain("default-src 'none'");
  const inner = page.frameLocator("iframe");
  await expect(inner.locator("#t")).toHaveText("Hello");
  expect(await page.title()).not.toBe("ran");
  await block.getByRole("button", { name: "Code", exact: true }).click();
  await expect(block).toContainText("<h1");
});

test("E10_C25 a markdown block previews as formatted text", async ({ page }) => {
  await open(page, fence("markdown", "# Title\n\n- one\n- two"));

  const block = answer(page).getByTestId("block");
  await expect(block.getByRole("heading", { name: "Title" })).toBeVisible();
  await block.getByRole("button", { name: "Code", exact: true }).click();
  await expect(block).toContainText("# Title");
});

test("E10_C26 a link in a html preview does nothing inside the frame", async ({ page }) => {
  await open(page, fence("html", '<a id="l" href="https://example.com/">go</a>'));

  const frame = page.frameLocator("iframe");
  await frame.locator("#l").click();
  await expect(frame.locator("#l")).toBeVisible();
  expect(page.url()).toContain("localhost");
});

test("E10_C27 the preview height fits the content up to a limit", async ({ page }) => {
  await open(
    page,
    `${fence("html", "<p>short</p>")}\n\n${fence("html", `<div style="height:2000px">tall</div>`)}`,
  );

  const frames = answer(page).locator("iframe");
  await expect(frames).toHaveCount(2);
  await page.waitForTimeout(300);
  const short = (await frames.nth(0).boundingBox())?.height ?? 0;
  const tall = (await frames.nth(1).boundingBox())?.height ?? 0;
  expect(short).toBeLessThan(120);
  expect(tall).toBeGreaterThanOrEqual(400);
  expect(tall).toBeLessThanOrEqual(490);
});

test("E10_C20 the diagram code is loaded only when an answer has a diagram", async ({ page }) => {
  const loaded: string[] = [];
  page.on("request", (request) => {
    if (/node_modules|\.vite\/deps|chunk/i.test(request.url()) && /mermaid/i.test(request.url()))
      loaded.push(request.url());
  });
  await open(page, "Just text and `code`.");
  await expect(answer(page)).toContainText("Just text");
  await page.waitForTimeout(300);

  expect(loaded).toEqual([]);
});

test("E10_C19 diagram text cannot run a script", async ({ page }) => {
  await open(
    page,
    fence(
      "mermaid",
      'graph TD\n  A["<img src=x onerror=window.__pwned=1>"] --> B["<script>window.__pwned=1</script>"]',
    ),
  );

  await expect(answer(page).getByTestId("block")).toHaveAttribute("data-mode", "preview");
  await page.waitForTimeout(1500);
  expect(
    await page.evaluate(() => (window as never as { __pwned?: number }).__pwned),
  ).toBeUndefined();
});

test("E10_C12 a formula still being streamed shows no error and no half-drawn formula", async ({
  page,
}) => {
  await open(page, "", {
    messages: [message(1, "c1", "user", "math")],
    streamChunks: ["It is $$\\frac{a", "}{b} = c", "$$ and that is all."],
    streamDelayMs: 250,
  });
  await page.getByPlaceholder(/Message/).fill("show it");
  await page.keyboard.press("Enter");

  await expect(answer(page)).toContainText("It is");
  await expect(answer(page).getByTestId("math-error")).toHaveCount(0);
  await expect(answer(page).locator(".katex-error")).toHaveCount(0);
  await expect(answer(page).locator(".katex").first()).toBeVisible({ timeout: 5000 });
  await expect(answer(page)).toContainText("and that is all.");
  await expect(answer(page).getByTestId("math-error")).toHaveCount(0);
});

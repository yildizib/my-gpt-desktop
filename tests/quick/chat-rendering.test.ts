import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EmptyChat } from "../../src/features/chat/EmptyChat";
import { Markdown } from "../../src/features/chat/Markdown";
import { MessageList } from "../../src/features/chat/MessageList";
import { PROMPT_SUGGESTIONS } from "../../src/features/chat/suggestions";
import type { ChatMessage } from "../../src/lib/chat-types";

describe("Rendering messages", () => {
  it("E02_C13 an open code block renders as code and keeps the text before it intact", () => {
    const html = renderToStaticMarkup(
      createElement(Markdown, { text: "Here is **the fix**:\n\n```ts\nconst answer = 4" }),
    );

    expect(html).toContain("<strong>the fix</strong>");
    expect(html).toContain('<pre class="block-code">');
    // the code is highlighted, so its text is spread over spans
    expect(html.replace(/<[^>]+>/g, "")).toContain("const answer = 4");
  });

  it("E02_C13 other unfinished markdown does not throw", () => {
    for (const text of ["**bold", "- item\n- ", "| a | b |\n|---", "[link](http://", "`code"]) {
      expect(() => renderToStaticMarkup(createElement(Markdown, { text }))).not.toThrow();
    }
  });

  it("E02_C14 a chat of 1000 messages does not mount all of them", () => {
    const messages: ChatMessage[] = Array.from({ length: 1000 }, (_, index) => ({
      id: index + 1,
      chatId: "c1",
      role: index % 2 === 0 ? "user" : "assistant",
      text: `message ${index}`,
    }));

    const html = renderToStaticMarkup(
      createElement(MessageList, { messages, modelName: "GPT-5", initialRenderCount: 20 }),
    );

    const mounted = html.match(/class="col msg-item"/g)?.length ?? 0;
    expect(mounted).toBeGreaterThan(0);
    expect(mounted).toBeLessThan(100);
  });

  it("E02_C24 an empty chat shows every prompt suggestion", () => {
    const html = renderToStaticMarkup(createElement(EmptyChat, { onPick: () => undefined }));

    for (const suggestion of PROMPT_SUGGESTIONS) expect(html).toContain(suggestion.title);
  });
});

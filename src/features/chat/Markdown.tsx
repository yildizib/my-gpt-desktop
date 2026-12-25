import { invoke } from "@tauri-apps/api/core";
import { type ComponentProps, isValidElement, memo, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import rehypeHighlight from "rehype-highlight";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { BlockView, StreamingContext } from "./rich/BlockView";
import { HtmlPreview } from "./rich/HtmlPreview";
import { MathPreview } from "./rich/MathPreview";
import { MermaidPreview } from "./rich/MermaidPreview";
import { prepareMath } from "./rich/math-source";

/** The plain text inside rendered children (highlighted code is a tree of spans). */
function textOf(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children);
  return "";
}

const MATH_LANGUAGES = ["math", "latex", "tex"];
const MARKDOWN_LANGUAGES = ["markdown", "md"];

/** A fenced block: code with a copy button, and a preview for the kinds that can be drawn. */
function CodeBlock({ children }: ComponentProps<"pre">) {
  const code = isValidElement<{ className?: string; children?: ReactNode }>(children)
    ? children
    : null;
  const classes = (code?.props.className ?? "").split(/\s+/);
  const language = classes.find((name) => name.startsWith("language-"))?.slice(9) ?? "";
  const source = textOf(code?.props.children).replace(/\n$/, "");
  const highlighted = <code className={code?.props.className}>{code?.props.children}</code>;

  if (language === "math" || MATH_LANGUAGES.includes(language)) {
    return (
      <BlockView label="math" code={source} preview={<MathPreview source={source} display />}>
        {highlighted}
      </BlockView>
    );
  }
  if (language === "html") {
    return (
      <BlockView label="html" code={source} preview={<HtmlPreview source={source} />}>
        {highlighted}
      </BlockView>
    );
  }
  if (language === "mermaid") {
    return (
      <BlockView label="mermaid" code={source} preview={<MermaidPreview source={source} />}>
        {highlighted}
      </BlockView>
    );
  }
  if (MARKDOWN_LANGUAGES.includes(language)) {
    return (
      <BlockView label="markdown" code={source} preview={<Markdown text={source} />}>
        {highlighted}
      </BlockView>
    );
  }
  return (
    <BlockView label={language || "text"} code={source}>
      {highlighted}
    </BlockView>
  );
}

/** Inline code; the inline formula of the math parser is also a `code` element. */
function InlineCode({ className, children, ...rest }: ComponentProps<"code">) {
  if (className?.includes("language-math")) {
    return <MathPreview source={textOf(children)} display={false} />;
  }
  return (
    <code className={className} {...rest}>
      {children}
    </code>
  );
}

/** Links open in the system browser, never inside the app window. */
function Link({ href, children }: ComponentProps<"a">) {
  return (
    <a
      href={href}
      onClick={(event) => {
        event.preventDefault();
        if (href && /^https?:\/\//.test(href)) void invoke("open_external", { url: href });
      }}
    >
      {children}
    </a>
  );
}

const COMPONENTS = { pre: CodeBlock, code: InlineCode, a: Link };

/**
 * Renders assistant text as markdown with highlighted code, math, diagrams and previews. An
 * unfinished code fence (no closing ``` yet) is a code block that runs to the end of the text, so
 * partial streamed answers render safely; while `streaming`, blocks show their code only.
 */
export const Markdown = memo(function Markdown({
  text,
  streaming = false,
}: {
  text: string;
  streaming?: boolean;
}) {
  return (
    <StreamingContext.Provider value={streaming}>
      <div className="md">
        <ReactMarkdown
          remarkPlugins={[remarkGfm, remarkMath]}
          rehypePlugins={[[rehypeHighlight, { detect: false, ignoreMissing: true }]]}
          components={COMPONENTS}
        >
          {prepareMath(text)}
        </ReactMarkdown>
      </div>
    </StreamingContext.Provider>
  );
});

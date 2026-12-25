import katex from "katex";
import "katex/dist/katex.min.css";

/** A formula in LaTeX. One that is not valid LaTeX is shown as its source with a short note. */
export function MathPreview({ source, display }: { source: string; display: boolean }) {
  let html: string;
  try {
    html = katex.renderToString(source, {
      displayMode: display,
      throwOnError: true,
      strict: "ignore",
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message.replace(/^KaTeX parse error: /, "") : "";
    return (
      <span className="math-error" data-testid="math-error" title={reason}>
        <code>{source}</code>
        <small> (not valid LaTeX)</small>
      </span>
    );
  }
  // KaTeX output is generated markup for the formula, with no user HTML in it
  // biome-ignore lint/security/noDangerouslySetInnerHtml: markup produced by KaTeX
  return <span data-testid="math" dangerouslySetInnerHTML={{ __html: html }} />;
}

import { useEffect, useState } from "react";

let counter = 0;

/** The theme the page is in, followed when it changes. */
const readTheme = (): "dark" | "light" =>
  document.documentElement.dataset.theme === "dark" ? "dark" : "light";

function usePageTheme(): "dark" | "light" {
  const [theme, setTheme] = useState(readTheme);
  useEffect(() => {
    const observer = new MutationObserver(() => setTheme(readTheme()));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => observer.disconnect();
  }, []);
  return theme;
}

/** A mermaid diagram. The library loads only when an answer has one; text cannot run scripts (strict level). */
export function MermaidPreview({ source }: { source: string }) {
  const theme = usePageTheme();
  const [result, setResult] = useState<{ svg: string } | { error: string } | null>(null);

  useEffect(() => {
    let current = true;
    setResult(null);
    (async () => {
      try {
        const { default: mermaid } = await import("mermaid");
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: "strict",
          theme: theme === "dark" ? "dark" : "default",
        });
        const { svg } = await mermaid.render(`mermaid-${counter++}`, source);
        if (current) setResult({ svg });
      } catch (error) {
        if (current) setResult({ error: error instanceof Error ? error.message : String(error) });
      }
    })();
    return () => {
      current = false;
    };
  }, [source, theme]);

  if (!result) return <p className="sub">Drawing the diagram…</p>;
  if ("error" in result) {
    return (
      <div data-testid="diagram-error">
        <p role="alert" style={{ color: "var(--danger)" }}>
          This diagram could not be drawn: {result.error.split("\n")[0]}
        </p>
        <pre className="block-code">{source}</pre>
      </div>
    );
  }
  return (
    <div
      className="diagram"
      data-testid="diagram"
      // the svg comes from mermaid at its strict security level, which sanitises the diagram text
      // biome-ignore lint/security/noDangerouslySetInnerHtml: sanitised svg of the diagram
      dangerouslySetInnerHTML={{ __html: result.svg }}
    />
  );
}

import { useRef, useState } from "react";

const MAX_HEIGHT = 480;

/** Nothing may be loaded: no scripts (the frame is sandboxed too), no network, only inline data images. */
const POLICY =
  "default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:; base-uri 'none'; form-action 'none'";

export function htmlDocument(source: string): string {
  return `<!doctype html><meta http-equiv="Content-Security-Policy" content="${POLICY}"><base target="_self"><style>body{font:14px -apple-system,sans-serif;margin:8px;color:#1c1c21;background:#fff}</style>${source}`;
}

/**
 * The page of an `html` block in a sandboxed frame: it runs no script, opens no window, submits no
 * form and cannot load anything. `allow-same-origin` is only there so the height can be measured;
 * without `allow-scripts` nothing inside can use it.
 */
export function HtmlPreview({ source }: { source: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(120);

  function fit() {
    // the body, not the page: the page is never shorter than the frame, so it could not shrink
    const body = frame.current?.contentDocument?.body;
    if (body) setHeight(Math.min(MAX_HEIGHT, Math.max(40, body.scrollHeight + 20)));
  }

  return (
    <iframe
      ref={frame}
      title="HTML preview"
      sandbox="allow-same-origin"
      referrerPolicy="no-referrer"
      srcDoc={htmlDocument(source)}
      onLoad={fit}
      style={{ width: "100%", height, border: 0, background: "#fff", borderRadius: 6 }}
    />
  );
}

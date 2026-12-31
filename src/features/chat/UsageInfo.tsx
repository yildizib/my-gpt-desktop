import { useEffect, useRef, useState } from "react";
import type { TokenUse } from "../../lib/chat-types";
import { providerOfModel } from "../../lib/providers";
import { loadCompaction } from "../../lifecycle/compaction-settings";
import { formatTokens } from "../../lifecycle/context-budget";
import { usageInfo } from "../../lifecycle/usage-info";
import { useAppStore } from "../../store/use-app-store";

const PROVIDER_NAMES = { openai: "OpenAI", gemini: "Gemini", claude: "Claude" } as const;
const NO_MESSAGES: never[] = [];
const NO_SEGMENTS: never[] = [];

function providerName(model: string): string {
  return model.startsWith("ollama:") ? "Ollama (local)" : PROVIDER_NAMES[providerOfModel(model)];
}

const sentReceived = (use: TokenUse) =>
  `↑ ${formatTokens(use.input)} sent · ↓ ${formatTokens(use.output)} received`;

/**
 * The right end of the strip (E27-C5): the last answer's sent and received tokens as the provider
 * reported them, and the ⓘ button that opens the details (E27-C6).
 */
export function UsageInfo({ chatId, model }: { chatId: string; model: string }) {
  const usage = useAppStore((state) => state.usageByChat[chatId]);
  const [open, setOpen] = useState(false);
  const last = usage?.last ?? null;

  return (
    <span className="usage">
      {last && (
        <span
          className="usage-last"
          title="The last answer's tokens, as the provider reported them"
        >
          ↑ {formatTokens(last.input)} ↓ {formatTokens(last.output)}
        </span>
      )}
      <button
        type="button"
        className="usage-btn"
        aria-label="Context and token use"
        aria-expanded={open}
        title="Context and token use"
        onClick={() => setOpen(!open)}
      >
        ⓘ
      </button>
      {open && <UsagePanel chatId={chatId} model={model} onClose={() => setOpen(false)} />}
    </span>
  );
}

function UsagePanel({
  chatId,
  model,
  onClose,
}: {
  chatId: string;
  model: string;
  onClose(): void;
}) {
  const usage = useAppStore((state) => state.usageByChat[chatId]);
  const segments = useAppStore((state) => state.summariesByChat[chatId] ?? NO_SEGMENTS);
  const messages = useAppStore((state) => state.messagesByChat[chatId] ?? NO_MESSAGES);
  const modelName = useAppStore(
    (state) => state.models.find((item) => item.id === model)?.name ?? model,
  );
  const panel = useRef<HTMLDivElement>(null);
  const [settings] = useState(() => loadCompaction(localStorage));
  const info = usageInfo({ model, segments, messages, usage, settings });
  const percent = (share: number) => `${Math.round(share * 100)}%`;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    // a click outside the panel closes it; the ⓘ button toggles it by itself
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node;
      const button = panel.current?.parentElement?.querySelector(".usage-btn");
      if (!panel.current?.contains(target) && !button?.contains(target)) onClose();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [onClose]);

  return (
    <div ref={panel} className="usage-panel" role="dialog" aria-label="Context and token use">
      <div className="usage-row">
        <span>Context</span>
        <span className="sp" />
        <span>
          {formatTokens(info.fill)} / {formatTokens(info.limit)} · {percent(info.share)}
          {info.fillEstimated && <em className="estimate"> (estimated)</em>}
        </span>
      </div>
      <div className="usage-bar" aria-hidden="true">
        <div
          className={info.share > info.threshold ? "fill warn" : "fill"}
          style={{ width: percent(Math.min(1, info.share)) }}
        />
        <div className="mark" style={{ left: percent(info.threshold) }} />
      </div>
      <div className="usage-row muted">
        {info.autoCompaction
          ? `Compacts at ${percent(info.threshold)} (${formatTokens(info.thresholdTokens)})`
          : `Automatic compaction is off (threshold ${percent(info.threshold)})`}
      </div>
      <div className="usage-row">
        <span>Next request</span>
        <span className="sp" />
        <span>
          ≈ {formatTokens(info.nextRequest)} <em className="estimate">(estimated)</em>
        </span>
      </div>

      <div className="usage-h">Summary</div>
      {info.segments.length === 0 ? (
        <div className="usage-row muted">No summary yet</div>
      ) : (
        <>
          {info.segments.map((segment) => (
            <div className="usage-row" key={segment.label}>
              <span>
                {segment.label}
                {segment.level > 0 && <span className="muted"> · level {segment.level}</span>}
              </span>
              <span className="sp" />
              <span>{formatTokens(segment.tokens)}</span>
            </div>
          ))}
          <div className="usage-row muted">
            {info.segments.length} segments · {formatTokens(info.segmentTokens)} tokens
          </div>
        </>
      )}

      <div className="usage-h">This chat</div>
      <div className="usage-row">
        <span>Answers</span>
        <span className="sp" />
        <span>{sentReceived(usage?.answers ?? { input: 0, output: 0 })}</span>
      </div>
      <div className="usage-row">
        <span>Compactions</span>
        <span className="sp" />
        <span>{sentReceived(usage?.compactions ?? { input: 0, output: 0 })}</span>
      </div>

      <div className="usage-h">Model</div>
      <div className="usage-row">
        <span>{providerName(model)}</span>
        <span className="sp" />
        <span>{modelName}</span>
      </div>
    </div>
  );
}

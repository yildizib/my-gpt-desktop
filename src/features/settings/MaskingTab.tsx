import { useState } from "react";
import {
  applyRules,
  createPreviewVault,
  DEFAULT_RULES,
  loadRules,
  type MaskingRule,
  saveRules,
  validateRule,
} from "../../lifecycle/masking-rules";

const SAMPLE =
  "Mail dana@acme.example about db1.corp (10.2.3.4). Dana's laptop is laptop-dana.local.";

/** The rules as saved: a rule whose edit is not valid keeps its last good version (or is not saved yet). */
function rulesToSave(drafts: MaskingRule[], previous: MaskingRule[]): MaskingRule[] {
  return drafts.flatMap((draft) => {
    if (validateRule(draft) === null) return [draft];
    const last = previous.find((rule) => rule.id === draft.id);
    return last ? [last] : [];
  });
}

/** The rules of the built-in masker: see them, try them, change them and go back to the defaults. */
export function MaskingTab() {
  const [saved, setSaved] = useState(loadRules);
  const [drafts, setDrafts] = useState(saved);
  const [sample, setSample] = useState(SAMPLE);

  function update(next: MaskingRule[]) {
    setDrafts(next);
    const toSave = rulesToSave(next, saved);
    saveRules(toSave);
    setSaved(toSave);
  }

  function change(id: string, patch: Partial<MaskingRule>) {
    update(drafts.map((rule) => (rule.id === id ? { ...rule, ...patch } : rule)));
  }

  function add() {
    update([
      ...drafts,
      { id: crypto.randomUUID(), name: "New rule", kind: "CUSTOM", pattern: "", enabled: true },
    ]);
  }

  const preview = applyRules(sample, drafts, createPreviewVault());

  return (
    <>
      <h2>Masking</h2>
      <p className="sub">
        These rules find sensitive values before a message is sent. Each match becomes a placeholder
        such as &lt;EMAIL_1&gt; and is restored in the answer. Patterns are regular expressions and
        ignore case.
      </p>
      {drafts.map((rule) => {
        const problem = validateRule(rule);
        return (
          <div className="card" key={rule.id} data-testid="rule">
            <div className="card-h">
              <h3>{rule.name || "Unnamed rule"}</h3>
              <span className="sp" />
              <button
                type="button"
                role="switch"
                aria-checked={rule.enabled}
                aria-label={`Use rule ${rule.name}`}
                className={rule.enabled ? "switch on" : "switch"}
                onClick={() => change(rule.id, { enabled: !rule.enabled })}
              />
            </div>
            <div className="field">
              <input
                aria-label="Rule name"
                placeholder="Name"
                value={rule.name}
                onChange={(event) => change(rule.id, { name: event.target.value })}
              />
              <input
                aria-label="Placeholder kind"
                placeholder="KIND"
                style={{ flex: "0 0 120px" }}
                value={rule.kind}
                onChange={(event) => change(rule.id, { kind: event.target.value })}
              />
            </div>
            <div className="field">
              <input
                aria-label="Pattern"
                placeholder="Regular expression"
                spellCheck={false}
                style={{ fontFamily: "var(--mono, monospace)" }}
                value={rule.pattern}
                onChange={(event) => change(rule.id, { pattern: event.target.value })}
              />
            </div>
            {problem && (
              <p role="alert" style={{ color: "var(--danger)" }}>
                {problem} This rule is not used until it is fixed.
              </p>
            )}
            <div className="field end">
              <button
                type="button"
                className="btn danger"
                onClick={() => update(drafts.filter((item) => item.id !== rule.id))}
              >
                Delete rule
              </button>
            </div>
          </div>
        );
      })}
      {drafts.length === 0 && (
        <div className="card">
          <p>No rules: nothing is masked by pattern. Add a rule or restore the defaults.</p>
        </div>
      )}
      <div className="field">
        <button type="button" className="btn primary" onClick={add}>
          Add rule
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => update(DEFAULT_RULES.map((rule) => ({ ...rule })))}
        >
          Restore defaults
        </button>
      </div>
      <div className="group-title">Try it</div>
      <div className="card">
        <div className="field stack">
          <label htmlFor="rule-sample">Sample text</label>
          <textarea
            id="rule-sample"
            className="skill"
            style={{ height: 90 }}
            value={sample}
            onChange={(event) => setSample(event.target.value)}
          />
          <span>What the model would receive</span>
          <div className="codebox" data-testid="rule-preview">
            {preview}
          </div>
        </div>
      </div>
    </>
  );
}

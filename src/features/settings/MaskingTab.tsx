import { useState } from "react";
import {
  applyRules,
  createPreviewVault,
  DEFAULT_RULES,
  loadRules,
  type MaskingRule,
  saveRules,
} from "../../lifecycle/masking-rules";
import { ConfirmDialog } from "./ConfirmDialog";
import { LocalModelSection } from "./LocalModelSection";
import { RuleForm } from "./RuleForm";
import { RuleList } from "./RuleList";
import { RuleTester } from "./RuleTester";

const SAMPLE =
  "Mail dana@acme.example about db1.corp (10.2.3.4). Dana's laptop is laptop-dana.local.";

/** The rules of the built-in masker: try them, and add, change, switch, delete or restore them. */
export function MaskingTab() {
  const [rules, setRules] = useState(loadRules);
  const [sample, setSample] = useState(SAMPLE);
  /** The rule in the form, "new" for one that is being added, or null for the list. */
  const [openRule, setOpenRule] = useState<MaskingRule | "new" | null>(null);
  const [deleting, setDeleting] = useState<MaskingRule | null>(null);
  const [restoring, setRestoring] = useState(false);

  function update(next: MaskingRule[]) {
    saveRules(next);
    setRules(next);
  }

  if (openRule !== null) {
    return (
      <RuleForm
        saved={openRule === "new" ? null : openRule}
        sample={sample}
        onSampleChange={setSample}
        onSave={(next) =>
          update(
            openRule === "new"
              ? [...rules, next]
              : rules.map((rule) => (rule.id === next.id ? next : rule)),
          )
        }
        onClose={() => setOpenRule(null)}
      />
    );
  }

  return (
    <>
      <h2>Masking</h2>
      <p className="sub">
        These rules find sensitive values before a message is sent. Each match becomes a placeholder
        such as &lt;EMAIL_1&gt; and is restored in the answer.
      </p>
      <div className="card">
        <RuleTester
          sample={sample}
          onSampleChange={setSample}
          resultLabel="What the model would receive"
          result={applyRules(sample, rules, createPreviewVault())}
        />
      </div>
      <div className="list-head rules">
        <h3>Rules</h3>
        <button type="button" className="btn" onClick={() => setRestoring(true)}>
          Restore defaults
        </button>
        <button type="button" className="btn primary" onClick={() => setOpenRule("new")}>
          Add rule
        </button>
      </div>
      <RuleList
        rules={rules}
        onSwitch={(rule) =>
          update(rules.map((item) => (item === rule ? { ...rule, enabled: !rule.enabled } : item)))
        }
        onEdit={setOpenRule}
        onDelete={setDeleting}
      />
      {rules.length === 0 && (
        <div className="card">
          <p>No rules: nothing is masked by pattern. Add a rule or restore the defaults.</p>
        </div>
      )}
      <LocalModelSection />
      {deleting && (
        <ConfirmDialog
          title="Delete this rule?"
          text={`“${deleting.name || "Unnamed rule"}” no longer masks anything in new messages.`}
          confirmLabel="Delete rule"
          cancelLabel="Cancel"
          onCancel={() => setDeleting(null)}
          onConfirm={() => {
            update(rules.filter((rule) => rule !== deleting));
            setDeleting(null);
          }}
        />
      )}
      {restoring && (
        <ConfirmDialog
          title="Restore the default rules?"
          text="The rules you added or changed are removed, and the default rules come back."
          confirmLabel="Restore defaults"
          cancelLabel="Cancel"
          onCancel={() => setRestoring(false)}
          onConfirm={() => {
            update(DEFAULT_RULES.map((rule) => ({ ...rule })));
            setRestoring(false);
          }}
        />
      )}
    </>
  );
}

import { useState } from "react";
import {
  applyRules,
  createPreviewVault,
  type MaskingRule,
  ruleProblems,
} from "../../lifecycle/masking-rules";
import { FormField } from "./FormField";
import { FormShell } from "./FormShell";
import { RuleTester } from "./RuleTester";

/** What the rule alone does to the sample, also while its name or kind is still missing. */
function previewOf(rule: MaskingRule, sample: string): string {
  const problems = ruleProblems(rule);
  if (rule.pattern === "") return "Enter a pattern to see the result.";
  if (problems.pattern) return "Correct the pattern to see the result.";
  const usable = {
    ...rule,
    name: "Preview",
    kind: problems.kind ? "VALUE" : rule.kind,
    enabled: true,
  };
  const result = applyRules(sample, [usable], createPreviewVault());
  return result === sample ? "Nothing in the sample matches this pattern." : result;
}

/** Adds or changes one rule, with a live preview of the pattern. Nothing is saved before Save. */
export function RuleForm({
  saved,
  sample,
  onSampleChange,
  onSave,
  onClose,
}: {
  /** `null` for a rule that is being added. */
  saved: MaskingRule | null;
  sample: string;
  onSampleChange(sample: string): void;
  onSave(rule: MaskingRule): void;
  onClose(): void;
}) {
  const [start] = useState<MaskingRule>(
    () => saved ?? { id: crypto.randomUUID(), name: "", kind: "", pattern: "", enabled: true },
  );
  const [draft, setDraft] = useState(start);
  const problems = ruleProblems(draft);
  const dirty = JSON.stringify(start) !== JSON.stringify(draft);
  const canSave = dirty && Object.keys(problems).length === 0;
  const edit = (patch: Partial<MaskingRule>) => setDraft({ ...draft, ...patch });

  return (
    <FormShell
      title={saved ? saved.name || "Unnamed rule" : "New masking rule"}
      dirty={dirty}
      testId="rule-form"
      onBack={onClose}
    >
      <fieldset className="form-part">
        <legend>Rule</legend>
        <div className="form-grid">
          <FormField
            label="Rule name"
            hint="A short description for the list."
            problem={problems.name}
            showProblem={saved !== null}
          >
            {(control) => (
              <input
                {...control}
                placeholder="Project name"
                value={draft.name}
                onChange={(event) => edit({ name: event.target.value })}
              />
            )}
          </FormField>
          <FormField
            label="Placeholder kind"
            hint={`The model sees <${problems.kind ? "PROJECT" : draft.kind}_1> instead of the value.`}
            problem={problems.kind}
            showProblem={saved !== null}
          >
            {(control) => (
              <input
                {...control}
                spellCheck={false}
                autoCapitalize="characters"
                placeholder="PROJECT"
                value={draft.kind}
                onChange={(event) => edit({ kind: event.target.value })}
              />
            )}
          </FormField>
        </div>
        <FormField
          label="Pattern"
          hint="A regular expression; capital and small letters are the same. To mask only a part of the match, write that part as (?<value>…)."
          problem={problems.pattern}
          showProblem={saved !== null}
        >
          {(control) => (
            <input
              {...control}
              className="mono"
              spellCheck={false}
              autoCapitalize="off"
              placeholder="PRJ-\d+"
              value={draft.pattern}
              onChange={(event) => edit({ pattern: event.target.value })}
            />
          )}
        </FormField>
        <RuleTester
          sample={sample}
          onSampleChange={onSampleChange}
          resultLabel="Result with only this rule"
          result={previewOf(draft, sample)}
        />
      </fieldset>
      <div className="form-actions">
        <span className="sp" />
        <button type="button" className="btn" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="btn primary"
          disabled={!canSave}
          onClick={() => {
            onSave({ ...draft, name: draft.name.trim() });
            onClose();
          }}
        >
          Save
        </button>
      </div>
    </FormShell>
  );
}

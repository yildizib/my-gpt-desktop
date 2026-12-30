import { useId } from "react";

/** A sample text beside what becomes of it. */
export function RuleTester({
  sample,
  onSampleChange,
  resultLabel,
  result,
}: {
  sample: string;
  onSampleChange(sample: string): void;
  resultLabel: string;
  result: string;
}) {
  const id = useId();
  return (
    <div className="sample-grid">
      <div className="form-field">
        <label htmlFor={id}>Sample text</label>
        <textarea
          id={id}
          spellCheck={false}
          value={sample}
          onChange={(event) => onSampleChange(event.target.value)}
        />
      </div>
      <div className="form-field">
        <strong>{resultLabel}</strong>
        <div className="codebox" data-testid="rule-preview">
          {result}
        </div>
      </div>
    </div>
  );
}

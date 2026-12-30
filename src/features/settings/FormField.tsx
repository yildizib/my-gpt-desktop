import { type ReactNode, useId, useState } from "react";

interface ControlProps {
  id: string;
  onBlur(): void;
  onInput(): void;
}

/**
 * A labelled field. Its problem is shown once the field was left or changed, in place of the hint,
 * so a new form does not start full of warnings and the buttons below do not move.
 */
export function FormField({
  label,
  hint,
  problem,
  showProblem = false,
  children,
}: {
  label: string;
  hint?: string;
  problem?: string;
  /** Shows the problem from the start, for something saved that cannot be used. */
  showProblem?: boolean;
  /** Renders the control with these properties. */
  children(control: ControlProps): ReactNode;
}) {
  const id = useId();
  const [touched, setTouched] = useState(false);
  const touch = () => setTouched(true);

  return (
    <div className="form-field">
      <label htmlFor={id}>{label}</label>
      {children({ id, onBlur: touch, onInput: touch })}
      {(touched || showProblem) && problem ? (
        <span className="form-note problem" role="alert">
          {problem}
        </span>
      ) : (
        <span className="form-note">{hint}</span>
      )}
    </div>
  );
}

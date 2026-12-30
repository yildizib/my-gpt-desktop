import { type ReactNode, useEffect } from "react";
import { useAppStore } from "../../store/use-app-store";

/** The frame of a settings form that takes the place of its list. */
export function FormShell({
  title,
  dirty,
  testId,
  onBack,
  children,
}: {
  title: string;
  /** Whether there are changes to lose; every way out then asks first. */
  dirty: boolean;
  testId: string;
  onBack(): void;
  children: ReactNode;
}) {
  const setUnsavedForm = useAppStore((state) => state.setUnsavedForm);
  const leaveForm = useAppStore((state) => state.leaveForm);

  useEffect(() => {
    setUnsavedForm(dirty);
    return () => setUnsavedForm(false);
  }, [dirty, setUnsavedForm]);

  return (
    <div className="form-shell" data-testid={testId}>
      <button type="button" className="back-btn" onClick={() => leaveForm(onBack)}>
        <span aria-hidden="true">‹</span> Back
      </button>
      <h3 className="form-title">{title}</h3>
      {children}
    </div>
  );
}

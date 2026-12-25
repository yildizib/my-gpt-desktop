import type { ScanFinding } from "./sensitive-scan";

/** One file in the dialog: what was found in it, or why it could not be checked. */
export interface ReviewFile {
  name: string;
  byKind: { kind: string; count: number }[];
  findings: ScanFinding[];
  /** Set when the file could not be checked or cannot be masked; the dialog shows it. */
  note: string | null;
}

/** The dialog that stops a send: first the check runs, then the user decides. */
export interface SensitiveReview {
  phase: "scanning" | "decide";
  progress: { done: number; total: number } | null;
  files: ReviewFile[];
}

export type ReviewDecision = "cancel" | "send";

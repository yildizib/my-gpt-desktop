/** The colours new tags are given in turn. A tag's colour can be changed in the Tags list. */
export const TAG_COLORS = [
  "#3b82f6",
  "#10b981",
  "#f59e0b",
  "#ef4444",
  "#8b5cf6",
  "#ec4899",
  "#14b8a6",
  "#6b7280",
] as const;

export function nextTagColor(tagCount: number): string {
  return TAG_COLORS[tagCount % TAG_COLORS.length] ?? TAG_COLORS[0];
}

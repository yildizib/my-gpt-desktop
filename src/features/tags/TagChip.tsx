import type { Tag } from "../../lib/chat-types";

/** A tag as a coloured label; with `onRemove` it has a button to take the tag off. */
export function TagChip({ tag, onRemove }: { tag: Tag; onRemove?: () => void }) {
  return (
    <span className="tag-chip" data-testid="tag-chip" style={{ borderColor: tag.color }}>
      <i className="tag-dot" style={{ background: tag.color }} />
      {tag.name}
      {onRemove && (
        <button
          type="button"
          className="tag-remove"
          aria-label={`Remove tag ${tag.name}`}
          onClick={onRemove}
        >
          ×
        </button>
      )}
    </span>
  );
}

/** The tags of a chat as small coloured dots for the sidebar. */
export function TagDots({ tags }: { tags: Tag[] }) {
  if (tags.length === 0) return null;
  return (
    <span
      className="tag-dots"
      role="img"
      aria-label={`Tags: ${tags.map((t) => t.name).join(", ")}`}
    >
      {tags.map((tag) => (
        <i key={tag.id} className="tag-dot" title={tag.name} style={{ background: tag.color }} />
      ))}
    </span>
  );
}

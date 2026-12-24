import { PROMPT_SUGGESTIONS } from "./suggestions";

export function EmptyChat({ onPick }: { onPick(prompt: string): void }) {
  return (
    <div className="messages">
      <div className="empty">
        <div>
          <h2>What can I help with?</h2>
          <p>Start a conversation, or pick a prompt.</p>
          <div className="suggest">
            {PROMPT_SUGGESTIONS.map((suggestion) => (
              <button
                type="button"
                key={suggestion.title}
                onClick={() => onPick(suggestion.prompt)}
              >
                <b>{suggestion.title}</b>
                <small>{suggestion.hint}</small>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

import { useAppStore } from "../../store/use-app-store";

/** Why an answer failed, one line per chat, so the error of a chat in the background is not lost. */
export function AnswerErrors() {
  const errors = useAppStore((state) => state.answerErrors);
  const chats = useAppStore((state) => state.chats);
  const clear = useAppStore((state) => state.clearAnswerError);
  return Object.entries(errors).map(([chatId, reason]) => (
    <div key={chatId} className="error-bar" role="alert">
      <b>{chats.find((chat) => chat.id === chatId)?.title ?? "Chat"}:</b> {reason}{" "}
      <button type="button" className="link-btn" onClick={() => clear(chatId)}>
        Dismiss
      </button>
    </div>
  ));
}

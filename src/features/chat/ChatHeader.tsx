import { useAppStore } from "../../store/use-app-store";

/** Header of the open chat: title, project selector and delete, as in the agreed prototype. */
export function ChatHeader() {
  const projects = useAppStore((state) => state.projects);
  const chat = useAppStore((state) => state.chats.find((item) => item.id === state.activeChatId));
  const moveChat = useAppStore((state) => state.moveChat);
  const deleteChat = useAppStore((state) => state.deleteChat);

  if (!chat) return <div className="head" />;

  return (
    <div className="head">
      <h1>{chat.title}</h1>
      <select
        className="pill-select"
        aria-label="Move to project"
        value={chat.projectId ?? ""}
        onChange={(event) => void moveChat(chat.id, event.target.value || null)}
      >
        <option value="">No project</option>
        {projects.map((project) => (
          <option key={project.id} value={project.id}>
            {project.name}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="icon-btn"
        aria-label="Delete chat"
        title="Delete chat"
        onClick={() => void deleteChat(chat.id)}
      >
        🗑
      </button>
    </div>
  );
}

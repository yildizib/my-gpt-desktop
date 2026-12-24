import { useAppStore } from "../../store/use-app-store";

/** Header of the open chat: title, model and project selectors, and delete, as in the agreed prototype. */
export function ChatHeader() {
  const projects = useAppStore((state) => state.projects);
  const models = useAppStore((state) => state.models);
  const chat = useAppStore((state) => state.chats.find((item) => item.id === state.activeChatId));
  const moveChat = useAppStore((state) => state.moveChat);
  const setModel = useAppStore((state) => state.setModel);
  const deleteChat = useAppStore((state) => state.deleteChat);

  if (!chat) return <div className="head" />;

  // a chat can hold a model the list no longer offers; keep it selectable so it is not silently changed
  const options = models.some((model) => model.id === chat.model)
    ? models
    : [...models, { id: chat.model, name: chat.model }];

  return (
    <div className="head">
      <h1>{chat.title}</h1>
      <select
        className="pill-select"
        aria-label="Model"
        value={chat.model}
        onChange={(event) => void setModel(chat.id, event.target.value)}
      >
        {options.map((model) => (
          <option key={model.id} value={model.id}>
            {model.name}
          </option>
        ))}
      </select>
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

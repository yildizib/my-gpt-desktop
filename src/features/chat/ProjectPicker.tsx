import { useAppStore } from "../../store/use-app-store";
import { SearchableSelect } from "../settings/SearchableSelect";

const NO_PROJECT = "none";

/** Moves the open chat into a project. The same searchable, styled box as the model box. */
export function ProjectPicker() {
  const projects = useAppStore((state) => state.projects);
  const chat = useAppStore((state) => state.chats.find((item) => item.id === state.activeChatId));
  const moveChat = useAppStore((state) => state.moveChat);
  if (!chat) return null;

  const items = [
    { id: NO_PROJECT, title: "No project" },
    ...projects.map((project) => ({ id: project.id, title: project.name })),
  ];

  return (
    <SearchableSelect
      id="chat-project"
      label="Projects"
      inputLabel="Move to project"
      variant="pill"
      items={items}
      value={chat.projectId ?? NO_PROJECT}
      onChange={(id) => void moveChat(chat.id, id === NO_PROJECT ? null : id)}
    />
  );
}

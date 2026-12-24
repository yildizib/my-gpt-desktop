import { useEffect, useRef, useState } from "react";
import { useAppStore } from "../../store/use-app-store";
import { projectOptions } from "./project-options";

/** Moves the open chat into a project. A searchable list that stays short with many projects. */
export function ProjectPicker() {
  const projects = useAppStore((state) => state.projects);
  const chat = useAppStore((state) => state.chats.find((item) => item.id === state.activeChatId));
  const moveChat = useAppStore((state) => state.moveChat);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  if (!chat) return null;
  const current = projects.find((project) => project.id === chat.projectId);
  const { shown, hidden } = projectOptions(projects, query);

  function choose(projectId: string | null) {
    if (chat) void moveChat(chat.id, projectId);
    setOpen(false);
    setQuery("");
  }

  return (
    <div className="picker" ref={root}>
      <button
        type="button"
        className="pill-select"
        aria-label="Move to project"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        📁 {current?.name ?? "No project"} ▾
      </button>
      {open && (
        <div className="picker-pop">
          <input
            // biome-ignore lint/a11y/noAutofocus: the list opens to be searched
            autoFocus
            aria-label="Search projects"
            placeholder="Search projects…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") setOpen(false);
              if (event.key === "Enter" && shown[0]) choose(shown[0].id);
            }}
          />
          <div role="listbox" aria-label="Projects">
            {query.trim() === "" && (
              <button
                type="button"
                role="option"
                aria-selected={!current}
                onClick={() => choose(null)}
              >
                No project
              </button>
            )}
            {shown.map((project) => (
              <button
                type="button"
                role="option"
                key={project.id}
                aria-selected={project.id === chat.projectId}
                onClick={() => choose(project.id)}
              >
                {project.name}
              </button>
            ))}
            {shown.length === 0 && <p className="picker-note">No matching project</p>}
            {hidden > 0 && <p className="picker-note">{hidden} more, type to search</p>}
          </div>
        </div>
      )}
    </div>
  );
}

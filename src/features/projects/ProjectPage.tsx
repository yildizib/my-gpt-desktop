import { useState } from "react";
import type { Project } from "../../lib/chat-types";
import { useAppStore } from "../../store/use-app-store";
import { chatsInProject, projectDeleteBlock } from "../sidebar/tree";

function ProjectForm({ project }: { project: Project }) {
  const models = useAppStore((state) => state.models);
  const chats = useAppStore((state) => state.chats);
  const saveProject = useAppStore((state) => state.saveProject);
  const openChat = useAppStore((state) => state.openChat);
  const folders = useAppStore((state) => state.folders);
  const deleteProject = useAppStore((state) => state.deleteProject);
  const deleteBlock = projectDeleteBlock(folders, chats, project.id);
  const [name, setName] = useState(project.name);
  const [instructions, setInstructions] = useState(project.instructions);
  const [defaultModel, setDefaultModel] = useState(project.defaultModel);
  const [saved, setSaved] = useState(false);
  const projectChats = chatsInProject(chats, project.id);
  const options = models.some((model) => model.id === defaultModel)
    ? models
    : [...models, { id: defaultModel, name: defaultModel }];

  async function save() {
    await saveProject({
      ...project,
      name: name.trim() || project.name,
      instructions,
      defaultModel,
    });
    setSaved(true);
  }

  return (
    <>
      <input
        className="input title-input"
        aria-label="Project name"
        value={name}
        onChange={(event) => {
          setName(event.target.value);
          setSaved(false);
        }}
      />
      <p className="sub">Shared instructions and defaults for every chat in this project.</p>
      <label className="label" htmlFor="project-instructions">
        Instructions
      </label>
      <textarea
        id="project-instructions"
        className="input"
        value={instructions}
        onChange={(event) => {
          setInstructions(event.target.value);
          setSaved(false);
        }}
      />
      <label className="label" htmlFor="project-model">
        Default model
      </label>
      <div className="field flush-top">
        <select
          id="project-model"
          value={defaultModel}
          onChange={(event) => {
            setDefaultModel(event.target.value);
            setSaved(false);
          }}
        >
          {options.map((model) => (
            <option key={model.id} value={model.id}>
              {model.name}
            </option>
          ))}
        </select>
      </div>
      <div className="label">Chats ({projectChats.length})</div>
      {projectChats.length === 0 ? (
        <p className="sub">No chats yet.</p>
      ) : (
        projectChats.map((chat) => (
          <div className="row chat-item" key={chat.id}>
            <button type="button" className="main-btn" onClick={() => openChat(chat.id)}>
              <span className="title">{chat.title}</span>
            </button>
          </div>
        ))
      )}
      <div className="field end">
        {deleteBlock && <span className="sub">{deleteBlock}</span>}
        <button
          type="button"
          className="btn"
          disabled={deleteBlock !== null}
          title={deleteBlock ?? undefined}
          onClick={() => void deleteProject(project.id)}
        >
          Delete project
        </button>
        {saved && <span className="saved">Saved</span>}
        <button type="button" className="btn primary" onClick={() => void save()}>
          Save
        </button>
      </div>
    </>
  );
}

export function ProjectPage() {
  const project = useAppStore((state) =>
    state.projects.find((item) => item.id === state.activeProjectId),
  );

  return (
    <>
      <div className="head">
        <h1>Project{project ? ` · ${project.name}` : ""}</h1>
      </div>
      <div className="page">
        <div className="wrap">
          {project ? <ProjectForm key={project.id} project={project} /> : <p>Project not found.</p>}
        </div>
      </div>
    </>
  );
}

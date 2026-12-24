import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SettingsTabs } from "../../src/features/settings/SettingsTabs";
import { applyTheme, loadTheme, saveTheme } from "../../src/features/settings/theme";
import { chatsInProject } from "../../src/features/sidebar/tree";
import { createAppStore } from "../../src/store/app-store";
import { chat, createMemoryChatApi, project, scriptedStreamer } from "../fakes/memory-chat-api";

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  };
}

async function loadedStore() {
  const api = createMemoryChatApi({
    projects: [project("p1", "Infra")],
    chats: [
      chat("c1", "Server audit", { projectId: "p1" }),
      chat("c2", "Quick question"),
      chat("c3", "Pinned one", { projectId: "p1", pinned: true }),
    ],
  });
  const store = createAppStore(api, scriptedStreamer([]));
  await store.getState().load();
  return { api, store };
}

describe("Settings screen", () => {
  it("E02_C27 the settings tabs are Connections, Plugins and Appearance and switching changes the active one", async () => {
    const { store } = await loadedStore();

    store.getState().openSettings();
    expect(store.getState().view).toBe("settings");
    expect(store.getState().settingsTab).toBe("connections");

    store.getState().setSettingsTab("appearance");
    expect(store.getState().settingsTab).toBe("appearance");

    const html = renderToStaticMarkup(
      createElement(SettingsTabs, { active: "appearance", onSelect: () => undefined }),
    );
    expect(html).toMatch(/Connections.*Plugins.*Appearance/s);
    expect(html).toMatch(/tab active[^>]*>Appearance/);
  });

  it("E02_C28 the theme choice is kept after a restart", () => {
    const storage = memoryStorage();
    expect(loadTheme(storage)).toBe("light");

    saveTheme(storage, "dark");

    expect(loadTheme(storage)).toBe("dark");
    const root = { dataset: {} as DOMStringMap };
    applyTheme(root, loadTheme(storage));
    expect(root.dataset.theme).toBe("dark");
  });

  it("E02_C28 an unknown stored value falls back to the light theme", () => {
    const storage = memoryStorage();
    storage.setItem("theme", "purple");
    expect(loadTheme(storage)).toBe("light");
  });
});

describe("Projects", () => {
  it("E02_C29 saved project settings are read back unchanged", async () => {
    const { api, store } = await loadedStore();
    const saved = {
      id: "p1",
      name: "Infra ops",
      instructions: "Be brief.\nÜnïcode 日本",
      defaultModel: "gpt-4.1",
    };

    await store.getState().saveProject(saved);

    expect(store.getState().projects).toEqual([saved]);
    expect(await api.listProjects()).toEqual([saved]);
  });

  it("E02_C29 a new project is created, listed and opened for editing", async () => {
    const { store } = await loadedStore();

    await store.getState().createProject();

    const { projects, activeProjectId, view, expandedProjectIds } = store.getState();
    expect(projects).toHaveLength(2);
    expect(projects[1]?.name).toBe("New project");
    expect(activeProjectId).toBe(projects[1]?.id);
    expect(view).toBe("project");
    expect(expandedProjectIds).toContain(projects[1]?.id);
  });

  it("E02_C30 the project screen lists the chats of that project and opening one shows the chat", async () => {
    const { store } = await loadedStore();
    store.getState().openProject("p1");
    expect(store.getState().view).toBe("project");

    const listed = chatsInProject(store.getState().chats, "p1");
    expect(listed.map((item) => item.id)).toEqual(["c3", "c1"]);

    store.getState().openChat("c1");
    expect(store.getState().view).toBe("chat");
    expect(store.getState().activeChatId).toBe("c1");
  });
});

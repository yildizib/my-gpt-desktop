import { useEffect, useRef } from "react";
import { AnswerErrors } from "./features/chat/AnswerErrors";
import { ChatHeader } from "./features/chat/ChatHeader";
import { ChatView } from "./features/chat/ChatView";
import { SensitiveDialog } from "./features/chat/SensitiveDialog";
import { ToolApprovalDialog } from "./features/chat/ToolApprovalDialog";
import { ExportDialog } from "./features/export/ExportDialog";
import { ProjectPage } from "./features/projects/ProjectPage";
import { SettingsPage } from "./features/settings/SettingsPage";
import { Sidebar } from "./features/sidebar/Sidebar";
import { shortcutAction } from "./features/sidebar/shortcuts";
import { appStore, useAppStore } from "./store/use-app-store";

export default function App() {
  const searchRef = useRef<HTMLInputElement>(null);
  const error = useAppStore((state) => state.error);
  const exportNotice = useAppStore((state) => state.exportNotice);
  const clearExportNotice = useAppStore((state) => state.clearExportNotice);
  const view = useAppStore((state) => state.view);

  useEffect(() => {
    void appStore.getState().load();

    function onKeyDown(event: KeyboardEvent) {
      const action = shortcutAction(event);
      if (!action) return;
      event.preventDefault();
      if (action === "focus-search") searchRef.current?.focus();
      else void appStore.getState().newChat();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <div className="app">
      <Sidebar ref={searchRef} />
      <main className="main">
        {error && (
          <div className="error-bar" role="alert">
            {error}
          </div>
        )}
        <AnswerErrors />
        {exportNotice && (
          <div className="error-bar" role="status">
            {exportNotice}{" "}
            <button type="button" className="link-btn" onClick={clearExportNotice}>
              Dismiss
            </button>
          </div>
        )}
        {view === "settings" ? (
          <SettingsPage />
        ) : view === "project" ? (
          <ProjectPage />
        ) : (
          <>
            <ChatHeader />
            <ChatView />
          </>
        )}
      </main>
      <ToolApprovalDialog />
      <SensitiveDialog />
      <ExportDialog />
    </div>
  );
}

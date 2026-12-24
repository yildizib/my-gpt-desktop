import { useEffect, useRef } from "react";
import { ChatHeader } from "./features/chat/ChatHeader";
import { Sidebar } from "./features/sidebar/Sidebar";
import { shortcutAction } from "./features/sidebar/shortcuts";
import { appStore, useAppStore } from "./store/use-app-store";

export default function App() {
  const searchRef = useRef<HTMLInputElement>(null);
  const error = useAppStore((state) => state.error);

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
        <ChatHeader />
        <div className="placeholder">The chat view arrives in E02 T03.</div>
      </main>
    </div>
  );
}

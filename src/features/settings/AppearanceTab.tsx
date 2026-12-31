import { useState } from "react";
import { applyTheme, loadTheme, saveTheme } from "./theme";

export function AppearanceTab() {
  const [theme, setTheme] = useState(() => loadTheme(localStorage));
  const dark = theme === "dark";

  function toggle() {
    const next = dark ? "light" : "dark";
    saveTheme(localStorage, next);
    applyTheme(document.documentElement, next);
    setTheme(next);
  }

  return (
    <>
      <h2>Appearance</h2>
      <p className="sub">Look and feel.</p>
      <div className="card">
        <div className="card-h">
          <h3>Dark theme</h3>
          <span className="sp" />
          <button
            type="button"
            role="switch"
            aria-checked={dark}
            aria-label="Dark theme"
            className={`switch ${dark ? "on" : ""}`}
            onClick={toggle}
          />
        </div>
      </div>
    </>
  );
}

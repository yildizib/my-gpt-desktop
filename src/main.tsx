import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { applyTheme, loadTheme } from "./features/settings/theme";
import { VaultGate } from "./features/vault/VaultGate";
import "./styles/app.css";

applyTheme(document.documentElement, loadTheme(localStorage));

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <VaultGate>
      <App />
    </VaultGate>
  </React.StrictMode>,
);

import { useEffect, useState } from "react";
import {
  type LocalModelSettings,
  loadLocalModelSettings,
  saveLocalModelSettings,
} from "../../lib/local-model-settings";
import { CLOUD_LABEL, isCloudModelName, offeredModels } from "../../lib/local-models";
import { type OllamaStatus, tauriOllamaApi } from "../../lib/tauri-ollama-api";
import { DEFAULT_MASKING_SKILL } from "../../lifecycle/masking-skill";
import { useAppStore } from "../../store/use-app-store";

/** Never throws: when the core cannot be asked, the answer is "not available". */
async function checkServer(settings: LocalModelSettings): Promise<OllamaStatus> {
  try {
    return await tauriOllamaApi.status(settings.address, settings.allowRemote);
  } catch {
    return {
      available: false,
      models: [],
      cloudModels: [],
      detail: "Ollama could not be checked.",
    };
  }
}

/** The local Ollama model that helps to mask, and its fallback to the code filter. */
export function OllamaTab() {
  const refreshModels = useAppStore((state) => state.refreshModels);
  const [settings, setSettings] = useState(loadLocalModelSettings);
  const [status, setStatus] = useState<OllamaStatus | null>(null);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);

  function change(patch: Partial<LocalModelSettings>) {
    const next = { ...settings, ...patch };
    setSettings(next);
    saveLocalModelSettings(next);
    // the installed models are offered in the model picker as local chats
    if ("enabled" in patch || "allowRemote" in patch || "allowCloud" in patch) void refreshModels();
  }

  // Look for the server when the card opens or the address changes, but only while it is switched on.
  useEffect(() => {
    if (!settings.enabled) {
      setStatus(null);
      return;
    }
    let current = true;
    void checkServer(settings).then((found) => current && setStatus(found));
    return () => {
      current = false;
    };
  }, [settings]);

  async function runTest() {
    setTesting(true);
    setTestResult(null);
    const found = await checkServer(settings);
    setStatus(found);
    if (!found.available) {
      setTestResult(
        `${found.detail ?? "Ollama is not available."} Masking keeps working with the built-in filter.`,
      );
    } else if (!settings.model) {
      setTestResult("Ollama is running. Choose a model to finish the test.");
    } else {
      try {
        const answer = await tauriOllamaApi.ask(
          settings.address,
          settings.allowRemote,
          settings.allowCloud,
          settings.model,
          "Reply with the single word: ok",
        );
        setTestResult(
          answer.text !== null
            ? `Ollama answered using ${settings.model}.`
            : `${answer.error ?? "No answer."} Masking keeps working with the built-in filter.`,
        );
      } catch {
        setTestResult("Ollama could not be asked. Masking keeps working with the built-in filter.");
      }
    }
    setTesting(false);
  }

  const models = status ? offeredModels(status, settings.allowCloud) : [];
  const hiddenCloud = status ? status.models.length - models.length : 0;
  return (
    <>
      <div className="tab-head">
        <h2>Ollama</h2>
        <span className="sp" />
        {settings.enabled && status?.available && <span className="badge ok">Running</span>}
        <button
          type="button"
          role="switch"
          aria-checked={settings.enabled}
          aria-label="Use a local model"
          className={settings.enabled ? "switch on" : "switch"}
          onClick={() => change({ enabled: !settings.enabled })}
        />
      </div>
      <p className="sub">
        A model on this computer helps to find sensitive values before a message is sent. It sees
        the real text and stays on this machine. Without it, the built-in filter masks emails,
        addresses and hosts.
      </p>
      {settings.enabled && (
        <>
          <fieldset className="setting-group">
            <legend>Server</legend>
            <div className="field">
              <input
                aria-label="Ollama address"
                autoComplete="off"
                value={settings.address}
                onChange={(event) => change({ address: event.target.value })}
                onBlur={() => void refreshModels()}
              />
              <button
                type="button"
                className="btn"
                disabled={testing}
                onClick={() => void runTest()}
              >
                {testing ? "Testing…" : "Test"}
              </button>
            </div>
            {status !== null && !status.available && (
              <p>
                {status.detail ?? "Ollama is not available."} Masking works with the built-in filter
                in the meantime.
              </p>
            )}
            {testResult && <p role="status">{testResult}</p>}
          </fieldset>
          <fieldset className="setting-group">
            <legend>Model</legend>
            <div className="field">
              <select
                aria-label="Ollama model"
                value={settings.model}
                onChange={(event) => change({ model: event.target.value })}
              >
                <option value="">
                  {models.length === 0 ? "No installed models found" : "Choose a model"}
                </option>
                {models.map(({ name, cloud }) => (
                  <option key={name} value={name}>
                    {cloud ? `${name} (${CLOUD_LABEL})` : name}
                  </option>
                ))}
              </select>
            </div>
            {models.length === 0 && status?.available && (
              <p>
                Install a model with Ollama (for example, run “ollama pull llama3.2”), then test
                again.
              </p>
            )}
            {hiddenCloud > 0 && (
              <p data-testid="cloud-hidden">
                {hiddenCloud === 1
                  ? "1 model runs on Ollama's servers and is hidden."
                  : `${hiddenCloud} models run on Ollama's servers and are hidden.`}{" "}
                They are not local: their text leaves this computer.
              </p>
            )}
          </fieldset>
          <fieldset className="setting-group">
            <legend>Permissions</legend>
            <label className="check-row">
              <input
                type="checkbox"
                checked={settings.allowCloud}
                onChange={(event) =>
                  change({
                    allowCloud: event.target.checked,
                    // a cloud model that was chosen stops being the helper when cloud models are off
                    ...(!event.target.checked && isCloudModelName(settings.model)
                      ? { model: "" }
                      : {}),
                  })
                }
              />{" "}
              Allow Ollama cloud models
            </label>
            <p className="warn-line">Your text leaves this computer.</p>
            <label className="check-row">
              <input
                type="checkbox"
                checked={settings.allowRemote}
                onChange={(event) => change({ allowRemote: event.target.checked })}
              />{" "}
              Allow a server on another computer
            </label>
            <p className="warn-line">It will see your real text.</p>
          </fieldset>
          <fieldset className="setting-group">
            <legend>Masking rule text</legend>
            <div className="field">
              <textarea
                aria-label="Masking rule text"
                className="skill"
                value={settings.skill === "" ? DEFAULT_MASKING_SKILL : settings.skill}
                onChange={(event) => change({ skill: event.target.value })}
              />
            </div>
            <div className="field end">
              <button
                type="button"
                className="btn"
                disabled={settings.skill === ""}
                onClick={() => change({ skill: "" })}
              >
                Reset to default
              </button>
            </div>
          </fieldset>
        </>
      )}
    </>
  );
}

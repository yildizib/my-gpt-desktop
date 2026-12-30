import { groupModels } from "../../lib/providers";
import { NO_MODEL } from "../../store/app-store";
import { useAppStore } from "../../store/use-app-store";

/** Chooses the model of the open chat; the models are grouped by provider. */
export function ModelPicker() {
  const models = useAppStore((state) => state.models);
  const chat = useAppStore((state) => state.chats.find((item) => item.id === state.activeChatId));
  const setModel = useAppStore((state) => state.setModel);
  const openSettings = useAppStore((state) => state.openSettings);
  const setSettingsTab = useAppStore((state) => state.setSettingsTab);
  if (!chat) return null;

  if (chat.model === NO_MODEL && models.length === 0) {
    return (
      <button
        type="button"
        className="pill-select"
        onClick={() => {
          setSettingsTab("providers");
          openSettings();
        }}
      >
        No model available: open Settings
      </button>
    );
  }

  // a chat can hold a model the list no longer offers; keep it selectable so it is not silently changed
  const options = models.some((model) => model.id === chat.model)
    ? models
    : [...models, { id: chat.model, name: chat.model }];

  return (
    <select
      className="pill-select"
      aria-label="Model"
      value={chat.model}
      onChange={(event) => void setModel(chat.id, event.target.value)}
    >
      {groupModels(options).map((group) => (
        <optgroup key={group.id} label={group.label}>
          {group.models.map((model) => (
            <option key={model.id} value={model.id}>
              {model.name}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

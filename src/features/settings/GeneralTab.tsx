import { useState } from "react";
import {
  loadCompaction,
  MAX_RATIO,
  MIN_RATIO,
  saveCompaction,
} from "../../lifecycle/compaction-settings";

/** Settings that are about how the app works rather than how it looks (E26-C10). */
export function GeneralTab() {
  const [compaction, setCompaction] = useState(() => loadCompaction(localStorage));

  function changeCompaction(next: typeof compaction) {
    saveCompaction(localStorage, next);
    setCompaction(loadCompaction(localStorage));
  }

  return (
    <>
      <h2>General</h2>
      <p className="sub">How long chats are handled. Type /compact in a chat to compact it now.</p>
      <div className="card">
        <div className="card-h">
          <h3>Compact long chats</h3>
          <span className="sp" />
          <button
            type="button"
            role="switch"
            aria-checked={compaction.auto}
            aria-label="Compact long chats automatically"
            className={`switch ${compaction.auto ? "on" : ""}`}
            onClick={() => changeCompaction({ ...compaction, auto: !compaction.auto })}
          />
        </div>
        <p className="sub">
          When a chat fills the model's context, the older messages are summarized so answers stay
          fast and cheaper. Your messages are never changed.
        </p>
        <label className="field">
          Compact after
          <input
            type="number"
            aria-label="Compaction threshold (percent of the context)"
            min={MIN_RATIO * 100}
            max={MAX_RATIO * 100}
            step={5}
            value={Math.round(compaction.ratio * 100)}
            disabled={!compaction.auto}
            onChange={(event) =>
              changeCompaction({ ...compaction, ratio: Number(event.target.value) / 100 })
            }
          />
          % of the context
        </label>
      </div>
    </>
  );
}

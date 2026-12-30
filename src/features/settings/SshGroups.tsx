import { useState } from "react";
import type { SshHost } from "../../lib/tools-api";

/** Adds and deletes the groups that sort the host list. */
export function SshGroups({
  groups,
  hosts,
  onAdd,
  onDelete,
}: {
  groups: string[];
  hosts: SshHost[];
  onAdd(name: string): Promise<void>;
  onDelete(name: string): Promise<void>;
}) {
  const [newGroup, setNewGroup] = useState("");

  return (
    <div className="card" data-testid="ssh-groups">
      <div className="card-h">
        <h3>Groups</h3>
      </div>
      <p>Groups only sort the list. A group with hosts cannot be deleted.</p>
      {groups.map((group) => {
        const count = hosts.filter((host) => host.group === group).length;
        return (
          <div className="group-row" key={group} data-testid="ssh-group-row">
            <span className="item-name">{group}</span>
            <span className="item-facts">{count === 1 ? "1 host" : `${count} hosts`}</span>
            <span className="sp" />
            <button
              type="button"
              className="btn danger"
              disabled={count > 0}
              title={count > 0 ? "Move or delete its hosts first" : undefined}
              aria-label={`Delete group ${group}`}
              onClick={() => void onDelete(group)}
            >
              Delete
            </button>
          </div>
        );
      })}
      <div className="field">
        <input
          aria-label="New group name"
          placeholder="New group"
          style={{ flex: "0 0 200px" }}
          value={newGroup}
          onChange={(event) => setNewGroup(event.target.value)}
        />
        <button
          type="button"
          className="btn"
          disabled={newGroup.trim() === ""}
          onClick={() => void onAdd(newGroup).then(() => setNewGroup(""))}
        >
          Add group
        </button>
      </div>
    </div>
  );
}

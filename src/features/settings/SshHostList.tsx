import type { SshHost } from "../../lib/tools-api";

export const UNGROUPED = "Ungrouped";

/** The saved hosts, one line each, under their group headings. */
export function SshHostList({
  hosts,
  groups,
  busy,
  onOpen,
  onSwitch,
}: {
  hosts: SshHost[];
  groups: string[];
  busy: boolean;
  onOpen(host: SshHost): void;
  onSwitch(host: SshHost): void;
}) {
  const sections = [...groups, UNGROUPED]
    .map((group) => ({
      group,
      hosts: hosts.filter((host) => (host.group || UNGROUPED) === group),
    }))
    .filter((section) => section.hosts.length > 0);

  return sections.map((section) => (
    <div key={section.group} data-testid="ssh-group" data-group={section.group}>
      {groups.length > 0 && <div className="group-title flush">{section.group}</div>}
      <div className="items">
        {section.hosts.map((host) => (
          <div className="item" key={host.id} data-testid="ssh-host">
            <button
              type="button"
              className="item-open"
              aria-label={`Open host ${host.name}`}
              onClick={() => onOpen(host)}
            >
              <span className="item-name">
                #{host.id} {host.name}
              </span>
              <span className="item-facts mono">
                {host.user}@{host.host}:{host.port}
              </span>
            </button>
            <button
              type="button"
              role="switch"
              aria-checked={host.enabled}
              aria-label={`Allow host ${host.name}`}
              className={host.enabled ? "switch on" : "switch"}
              disabled={busy}
              onClick={() => onSwitch(host)}
            />
            <span className="item-more" aria-hidden="true">
              ›
            </span>
          </div>
        ))}
      </div>
    </div>
  ));
}

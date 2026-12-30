import type { McpServer } from "../../lib/tools-api";

/** The saved servers, one line each, with the reason when the last connection failed. */
export function McpServerList({
  servers,
  errors,
  busy,
  onOpen,
  onSwitch,
}: {
  servers: McpServer[];
  /** The last connection error of each server, by name. */
  errors: Record<string, string>;
  busy: boolean;
  onOpen(server: McpServer): void;
  onSwitch(server: McpServer): void;
}) {
  if (servers.length === 0) return null;
  return (
    <div className="items">
      {servers.map((server) => (
        <div className="item" key={server.name} data-testid="mcp-server">
          <button
            type="button"
            className="item-open"
            aria-label={`Open server ${server.name}`}
            onClick={() => onOpen(server)}
          >
            <span className="item-name">{server.name}</span>
            <span className="item-text">
              <span className="item-line">
                <span className="item-kind">
                  {server.transport === "stdio" ? "Program" : "Web address"}
                </span>
                <span className="item-facts mono">
                  {server.transport === "stdio"
                    ? [server.command, ...server.args].join(" ")
                    : server.url}
                </span>
              </span>
              {errors[server.name] && (
                <span className="item-problem">Last connection failed: {errors[server.name]}</span>
              )}
            </span>
          </button>
          <button
            type="button"
            role="switch"
            aria-checked={server.enabled}
            aria-label={`Use server ${server.name}`}
            className={server.enabled ? "switch on" : "switch"}
            disabled={busy}
            onClick={() => onSwitch(server)}
          />
          <span className="item-more" aria-hidden="true">
            ›
          </span>
        </div>
      ))}
    </div>
  );
}

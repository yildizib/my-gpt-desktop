import { tauriToolsApi } from "../../lib/tools-api";
import { McpServersSection } from "./McpServersSection";
import { SshHostsSection } from "./SshHostsSection";
import { WebAccessSection } from "./WebAccessSection";

/** Where the tools the model can call are set up. Nothing is on until you add and switch it on. */
export function ToolsTab() {
  return (
    <>
      <h2>Tools</h2>
      <p className="sub">
        Tools let the model do things on your behalf. Every call is shown to you first, and nothing
        runs without your approval.
      </p>
      <SshHostsSection api={tauriToolsApi} />
      <McpServersSection api={tauriToolsApi} />
      <WebAccessSection api={tauriToolsApi} />
    </>
  );
}

import { tauriToolsApi } from "../../lib/tools-api";
import type { ToolsTab as ToolsTabId } from "../../store/app-store";
import { useAppStore } from "../../store/use-app-store";
import { McpServersSection } from "./McpServersSection";
import { SshHostsSection } from "./SshHostsSection";
import { SubTabs } from "./SubTabs";
import { WebAccessSection } from "./WebAccessSection";

const TABS: ReadonlyArray<{ id: ToolsTabId; label: string }> = [
  { id: "ssh", label: "SSH hosts" },
  { id: "mcp", label: "MCP servers" },
  { id: "web", label: "Web access" },
];

/** Where the tools the model can call are set up. Nothing is on until you add and switch it on. */
export function ToolsTab() {
  const tab = useAppStore((state) => state.toolsTab);
  const setToolsTab = useAppStore((state) => state.setToolsTab);

  return (
    <>
      <h2>Tools</h2>
      <p className="sub">
        Tools let the model do things on your behalf. Every call is shown to you first, and nothing
        runs without your approval.
      </p>
      <SubTabs label="Tools" tabs={TABS} active={tab} onSelect={setToolsTab} />
      {tab === "ssh" && <SshHostsSection api={tauriToolsApi} />}
      {tab === "mcp" && <McpServersSection api={tauriToolsApi} />}
      {tab === "web" && <WebAccessSection api={tauriToolsApi} />}
    </>
  );
}

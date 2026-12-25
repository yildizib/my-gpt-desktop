import { invoke } from "@tauri-apps/api/core";

export interface SshHost {
  name: string;
  host: string;
  user: string;
  port: number;
  enabled: boolean;
}

export interface McpServer {
  name: string;
  transport: "stdio" | "http";
  command: string;
  args: string[];
  url: string;
  enabled: boolean;
}

/** What "Test" found out about a host. */
export interface HostTest {
  status: "ok" | "unknown_key" | "key_changed" | "failed";
  message: string;
}

/** The tool setup that lives in the Rust core. */
export interface ToolsApi {
  listSshHosts(): Promise<SshHost[]>;
  saveSshHosts(hosts: SshHost[]): Promise<void>;
  testSshHost(name: string): Promise<HostTest>;
  trustSshHost(name: string): Promise<void>;
  listMcpServers(): Promise<McpServer[]>;
  saveMcpServers(servers: McpServer[]): Promise<void>;
  /** The last connection error of each server, by name. */
  mcpErrors(): Promise<Record<string, string>>;
  /** The names of the tools the server offers; no tool is called. */
  testMcpServer(server: McpServer): Promise<string[]>;
}

export const tauriToolsApi: ToolsApi = {
  listSshHosts: () => invoke("list_ssh_hosts"),
  saveSshHosts: (list) => invoke("save_ssh_hosts", { list }),
  testSshHost: (name) => invoke("test_ssh_host", { name }),
  trustSshHost: (name) => invoke("accept_ssh_host_key", { name }),
  listMcpServers: () => invoke("list_mcp_servers"),
  saveMcpServers: (list) => invoke("save_mcp_servers", { list }),
  mcpErrors: () => invoke("mcp_errors"),
  testMcpServer: (server) => invoke("test_mcp_server", { server }),
};

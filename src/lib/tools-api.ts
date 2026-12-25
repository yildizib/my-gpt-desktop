import { invoke } from "@tauri-apps/api/core";

export type SshAuth = "agent" | "key" | "password";

export interface SshHost {
  /** The number the chat uses ("#2"); 0 while the host is new. */
  id: number;
  name: string;
  /** Only for sorting the list. */
  group: string;
  host: string;
  user: string;
  port: number;
  auth: SshAuth;
  keyPath: string;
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
export interface WebSettings {
  enabled: boolean;
  /** A SearXNG address; empty means DuckDuckGo. */
  searxng: string;
}

export interface ToolsApi {
  listSshHosts(): Promise<SshHost[]>;
  /** Returns the list as saved, with the numbers of new hosts filled in. */
  sshGroups(): Promise<string[]>;
  addSshGroup(name: string): Promise<string[]>;
  deleteSshGroup(name: string): Promise<string[]>;
  saveSshHosts(hosts: SshHost[]): Promise<SshHost[]>;
  /** The numbers of the hosts that have a saved password or passphrase; never the secret. */
  sshHostsWithSecret(): Promise<number[]>;
  setSshSecret(id: number, secret: string): Promise<void>;
  clearSshSecret(id: number): Promise<void>;
  testSshHost(id: number): Promise<HostTest>;
  trustSshHost(id: number): Promise<void>;
  listMcpServers(): Promise<McpServer[]>;
  saveMcpServers(servers: McpServer[]): Promise<void>;
  /** The last connection error of each server, by name. */
  mcpErrors(): Promise<Record<string, string>>;
  /** The names of the tools the server offers; no tool is called. */
  testMcpServer(server: McpServer): Promise<string[]>;
  getWebSettings(): Promise<WebSettings>;
  saveWebSettings(settings: WebSettings): Promise<void>;
}

export const tauriToolsApi: ToolsApi = {
  listSshHosts: () => invoke("list_ssh_hosts"),
  sshGroups: () => invoke("ssh_groups"),
  addSshGroup: (name) => invoke("add_ssh_group", { name }),
  deleteSshGroup: (name) => invoke("delete_ssh_group", { name }),
  saveSshHosts: (list) => invoke("save_ssh_hosts", { list }),
  sshHostsWithSecret: () => invoke("ssh_hosts_with_secret"),
  setSshSecret: (id, secret) => invoke("set_ssh_secret", { id, secret }),
  clearSshSecret: (id) => invoke("clear_ssh_secret", { id }),
  testSshHost: (id) => invoke("test_ssh_host", { id }),
  trustSshHost: (id) => invoke("accept_ssh_host_key", { id }),
  listMcpServers: () => invoke("list_mcp_servers"),
  saveMcpServers: (list) => invoke("save_mcp_servers", { list }),
  mcpErrors: () => invoke("mcp_errors"),
  testMcpServer: (server) => invoke("test_mcp_server", { server }),
  getWebSettings: () => invoke("get_web_settings"),
  saveWebSettings: (settings) => invoke("save_web_settings", { settings }),
};

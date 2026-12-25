import type { McpServer, SshHost } from "../../lib/tools-api";

/** The reason for each field that is not valid, by field name. */
export type Problems = Partial<Record<string, string>>;

const plain = (text: string) => text !== "" && !text.startsWith("-") && !/\s/.test(text);

export function validateHost(host: SshHost, otherNames: readonly string[]): Problems {
  const problems: Problems = {};
  if (host.name.trim() === "") problems.name = "Give the host a name.";
  else if (otherNames.includes(host.name)) problems.name = "Another host has this name.";
  if (!plain(host.host)) problems.host = "Enter the host name or address, without spaces.";
  if (!plain(host.user)) problems.user = "Enter the user, without spaces.";
  if (!Number.isInteger(host.port) || host.port < 1 || host.port > 65535) {
    problems.port = "The port must be a number from 1 to 65535.";
  }
  return problems;
}

export function validateServer(server: McpServer, otherNames: readonly string[]): Problems {
  const problems: Problems = {};
  if (server.name.trim() === "") problems.name = "Give the server a name.";
  else if (otherNames.includes(server.name)) problems.name = "Another server has this name.";
  if (server.transport === "stdio" && server.command.trim() === "") {
    problems.command = "Enter the command that starts the server.";
  }
  if (server.transport === "http" && !/^https?:\/\/\S+$/.test(server.url)) {
    problems.url = "The address must start with http:// or https://.";
  }
  return problems;
}

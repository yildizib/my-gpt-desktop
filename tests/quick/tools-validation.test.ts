import { describe, expect, it } from "vitest";
import { validateHost, validateServer } from "../../src/features/settings/tools-validation";

describe("E20_C14 a name that is already used", () => {
  it("E20_C14 is refused for a server and a host, also with spaces around it", () => {
    const server = {
      name: " files ",
      transport: "stdio" as const,
      command: "/bin/files",
      args: [],
      url: "",
      enabled: true,
    };
    const host = {
      id: 0,
      name: "db1 ",
      group: "",
      host: "db1.example",
      user: "ops",
      port: 22,
      auth: "agent" as const,
      keyPath: "",
      enabled: true,
    };
    expect(validateServer(server, ["files"]).name).toBe("Another server has this name.");
    expect(validateHost(host, ["db1"]).name).toBe("Another host has this name.");
    expect(validateServer(server, ["other"])).toEqual({});
    expect(validateHost(host, ["other"])).toEqual({});
  });
});

import { describe, expect, it } from "vitest";
import { buildSidebarTree } from "../../src/features/sidebar/tree";
import { chat, project } from "../fakes/memory-chat-api";

const infra = project("p1", "Infra");

describe("Sidebar tree", () => {
  it("E02_C7 a chat inside a project is listed under that project and a chat without one under Chats", () => {
    const tree = buildSidebarTree(
      [infra],
      [chat("c1", "Server audit", { projectId: "p1" }), chat("c2", "Quick question")],
      null,
    );

    expect(tree.projects).toHaveLength(1);
    expect(tree.projects[0]?.chats.map((item) => item.title)).toEqual(["Server audit"]);
    expect(tree.standaloneChats.map((item) => item.title)).toEqual(["Quick question"]);
  });

  it("E02_C9 pinned chats are listed first within their group and keep their order otherwise", () => {
    const chats = [
      chat("a", "A"),
      chat("b", "B", { pinned: true }),
      chat("c", "C"),
      chat("d", "D", { pinned: true }),
    ];

    const tree = buildSidebarTree([], chats, null);

    expect(tree.standaloneChats.map((item) => item.id)).toEqual(["b", "d", "a", "c"]);
  });

  it("E02_C10 a search result limits the tree and hides projects without a match", () => {
    const other = project("p2", "Writing");
    const chats = [
      chat("c1", "Server audit", { projectId: "p1" }),
      chat("c2", "Blog outline", { projectId: "p2" }),
      chat("c3", "Trip ideas"),
    ];

    const tree = buildSidebarTree([infra, other], chats, new Set(["c1", "c3"]));

    expect(tree.projects.map((group) => group.project.id)).toEqual(["p1"]);
    expect(tree.standaloneChats.map((item) => item.id)).toEqual(["c3"]);
  });
});

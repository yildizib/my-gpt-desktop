import { describe, expect, it } from "vitest";
import { arrowTarget, shortcutAction } from "../../src/features/sidebar/shortcuts";

const press = (key: string, modifiers: { metaKey?: boolean; ctrlKey?: boolean } = {}) =>
  shortcutAction({ key, metaKey: false, ctrlKey: false, ...modifiers });

describe("Sidebar shortcuts", () => {
  it("E02_C22 the search shortcut focuses search and the new chat shortcut opens a new chat", () => {
    expect(press("k", { metaKey: true })).toBe("focus-search");
    expect(press("K", { metaKey: true })).toBe("focus-search");
    expect(press("n", { metaKey: true })).toBe("new-chat");
  });

  it("E02_C22 a plain key press or an unknown shortcut does nothing", () => {
    expect(press("k")).toBeNull();
    expect(press("n")).toBeNull();
    expect(press("x", { metaKey: true })).toBeNull();
  });
});

describe("Arrow navigation in the sidebar", () => {
  it("E02_C11 arrow keys move between rows and stay inside the list", () => {
    expect(arrowTarget("ArrowDown", 0, 3)).toBe(1);
    expect(arrowTarget("ArrowDown", 2, 3)).toBe(2);
    expect(arrowTarget("ArrowUp", 2, 3)).toBe(1);
    expect(arrowTarget("ArrowUp", 0, 3)).toBe(0);
    expect(arrowTarget("ArrowDown", -1, 3)).toBe(0);
    expect(arrowTarget("Home", 2, 3)).toBe(0);
    expect(arrowTarget("End", 0, 3)).toBe(2);
    expect(arrowTarget("a", 0, 3)).toBeNull();
    expect(arrowTarget("ArrowDown", 0, 0)).toBeNull();
  });
});

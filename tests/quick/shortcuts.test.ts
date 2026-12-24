import { describe, expect, it } from "vitest";
import { shortcutAction } from "../../src/features/sidebar/shortcuts";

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

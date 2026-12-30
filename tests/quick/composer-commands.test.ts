import { describe, expect, it } from "vitest";
import { matchingCommands } from "../../src/features/chat/composer-keys";

const names = (text: string) => matchingCommands(text).map((command) => command.name);

describe("E27_C8 the '/' list offers the commands that begin with the typed word", () => {
  it("opens on a '/' word at the very start and filters by it", () => {
    expect(names("/")).toEqual(["/compact"]);
    expect(names("/co")).toEqual(["/compact"]);
    expect(names("/compact")).toEqual(["/compact"]);
  });

  it("stays closed for other text, a word with no command, and once text follows", () => {
    expect(names("")).toEqual([]);
    expect(names("hello /")).toEqual([]);
    expect(names("/x")).toEqual([]);
    expect(names("/compact keep the code")).toEqual([]);
    expect(names("/compact ")).toEqual([]);
  });
});

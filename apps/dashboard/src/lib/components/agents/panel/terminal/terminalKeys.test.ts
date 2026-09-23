import { describe, expect, it } from "vitest";
import { arrowSequence, controlCharacterFor, isTerminalToggleShortcut } from "./terminalKeys";

describe("arrowSequence", () => {
  it("uses CSI sequences in normal cursor mode", () => {
    expect(arrowSequence("up", false)).toBe("\x1b[A");
    expect(arrowSequence("down", false)).toBe("\x1b[B");
    expect(arrowSequence("right", false)).toBe("\x1b[C");
    expect(arrowSequence("left", false)).toBe("\x1b[D");
  });

  it("uses SS3 sequences in application cursor mode", () => {
    expect(arrowSequence("up", true)).toBe("\x1bOA");
    expect(arrowSequence("left", true)).toBe("\x1bOD");
  });
});

describe("controlCharacterFor", () => {
  it("maps letters in either case to their control characters", () => {
    expect(controlCharacterFor("c")).toBe("\x03");
    expect(controlCharacterFor("C")).toBe("\x03");
    expect(controlCharacterFor("a")).toBe("\x01");
    expect(controlCharacterFor("z")).toBe("\x1a");
  });

  it("maps the control symbols", () => {
    expect(controlCharacterFor("[")).toBe("\x1b");
    expect(controlCharacterFor(" ")).toBe("\x00");
    expect(controlCharacterFor("?")).toBe("\x7f");
  });

  it("returns undefined for keys without a control character", () => {
    expect(controlCharacterFor("1")).toBeUndefined();
    expect(controlCharacterFor("Enter")).toBeUndefined();
    expect(controlCharacterFor("é")).toBeUndefined();
  });
});

describe("isTerminalToggleShortcut", () => {
  const keyEvent = (init: KeyboardEventInit) =>
    ({ altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, ...init }) as KeyboardEvent;

  it("matches Ctrl+` with and without Shift", () => {
    expect(isTerminalToggleShortcut(keyEvent({ ctrlKey: true, code: "Backquote" }))).toBe(true);
    expect(
      isTerminalToggleShortcut(keyEvent({ ctrlKey: true, shiftKey: true, code: "Backquote" })),
    ).toBe(true);
  });

  it("ignores other chords", () => {
    expect(isTerminalToggleShortcut(keyEvent({ code: "Backquote" }))).toBe(false);
    expect(isTerminalToggleShortcut(keyEvent({ ctrlKey: true, code: "KeyC" }))).toBe(false);
    expect(
      isTerminalToggleShortcut(keyEvent({ ctrlKey: true, metaKey: true, code: "Backquote" })),
    ).toBe(false);
  });
});

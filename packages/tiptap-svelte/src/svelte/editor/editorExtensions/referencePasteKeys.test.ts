// @vitest-environment jsdom

import { describe, expect, it } from "vitest";
import { referencePasteKeyIntent } from "./referencePasteKeys";

const intentOf = (key: string, modifiers: KeyboardEventInit = {}) =>
  referencePasteKeyIntent(new KeyboardEvent("keydown", { key, ...modifiers }));

describe("referencePasteKeyIntent", () => {
  it.each([" ", "x", "X", ",", "1", "\u00e9"])("waits for %j to land as text", (key) => {
    expect(intentOf(key)).toBe("wait");
  });

  it("waits for text typed with Option or AltGr", () => {
    expect(intentOf("@", { altKey: true })).toBe("wait");
    expect(intentOf("@", { altKey: true, ctrlKey: true })).toBe("wait");
  });

  it.each(["Shift", "Control", "Alt", "AltGraph", "Meta", "CapsLock"])(
    "waits while only %s is held",
    (key) => {
      expect(intentOf(key)).toBe("wait");
    },
  );

  it.each(["Process", "Dead", "Unidentified"])("waits for the input method on %s", (key) => {
    expect(intentOf(key)).toBe("wait");
  });

  it("waits while a composition is active", () => {
    expect(intentOf("Enter", { isComposing: true })).toBe("wait");
  });

  it.each(["Backspace", "Delete"])("keeps the pasted text on %s", (key) => {
    expect(intentOf(key)).toBe("keep");
  });

  it("keeps the pasted text on undo and redo", () => {
    expect(intentOf("z", { metaKey: true })).toBe("keep");
    expect(intentOf("z", { ctrlKey: true })).toBe("keep");
    expect(intentOf("Z", { metaKey: true, shiftKey: true })).toBe("keep");
  });

  it.each(["ArrowLeft", "ArrowRight", "Home", "End", "PageDown", "F5"])(
    "moves on with %s",
    (key) => {
      expect(intentOf(key)).toBe("leave");
    },
  );

  it("moves on with a shortcut", () => {
    expect(intentOf("Enter", { metaKey: true })).toBe("leave");
    expect(intentOf("Enter", { shiftKey: true })).toBe("leave");
    expect(intentOf("a", { metaKey: true })).toBe("leave");
    expect(intentOf("b", { ctrlKey: true })).toBe("leave");
  });
});

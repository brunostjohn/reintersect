import type { KeyInput } from "./types";
import { describe, expect, it } from "vitest";
import { isGestureEvent, keyIntent } from "./gestures";

const key = (input: Partial<KeyInput>): KeyInput => ({
  key: "",
  shiftKey: false,
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  ...input,
});

describe("keyIntent", () => {
  it.each([
    ["ArrowRight", {}, { kind: "move", direction: "right" }],
    ["ArrowUp", {}, { kind: "move", direction: "up" }],
    ["ArrowRight", { shiftKey: true }, { kind: "pan", delta: { x: -80, y: -0 } }],
    ["ArrowUp", { shiftKey: true }, { kind: "pan", delta: { x: -0, y: 80 } }],
    ["ArrowLeft", { shiftKey: true, altKey: true }, { kind: "pan", delta: { x: 320, y: -0 } }],
    ["+", {}, { kind: "zoom", factor: 1.5 }],
    ["=", {}, { kind: "zoom", factor: 1.5 }],
    ["-", {}, { kind: "zoom", factor: 1 / 1.5 }],
    ["0", {}, { kind: "fit" }],
    ["Home", {}, { kind: "home" }],
    ["Enter", {}, { kind: "centre" }],
    ["Escape", {}, { kind: "escape" }],
  ])("maps %s %o", (name, modifiers, intent) => {
    expect(keyIntent(key({ key: name, ...modifiers }))).toStrictEqual(intent);
  });

  it("leaves browser shortcuts and other keys alone", () => {
    expect(keyIntent(key({ key: "=", metaKey: true }))).toBeNull();
    expect(keyIntent(key({ key: "0", ctrlKey: true }))).toBeNull();
    expect(keyIntent(key({ key: "a" }))).toBeNull();
    expect(keyIntent(key({ key: "Tab" }))).toBeNull();
  });
});

describe("isGestureEvent", () => {
  it("recognises the Safari gesture shape only", () => {
    const gesture = Object.assign(new Event("gesturechange"), {
      scale: 1.2,
      clientX: 4,
      clientY: 6,
    });

    expect(isGestureEvent(gesture)).toBe(true);
    expect(isGestureEvent(new Event("gesturechange"))).toBe(false);
  });
});

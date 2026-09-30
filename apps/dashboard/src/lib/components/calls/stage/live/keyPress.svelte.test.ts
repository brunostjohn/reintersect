import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isStageKeyEvent } from "./keyHold.svelte";
import { useKeyPress } from "./keyPress.svelte";

const cleanups = new Set<() => void>();

const makePress = (initiallyEnabled = true) => {
  const state = $state({ enabled: initiallyEnabled });
  const onPress = vi.fn();
  const cleanup = $effect.root(() => {
    useKeyPress({ key: "q", enabled: () => state.enabled, onPress });
  });

  cleanups.add(cleanup);
  flushSync();

  return { onPress, state };
};

const press = (init: KeyboardEventInit, target: EventTarget = window) =>
  target.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }));

afterEach(() => {
  for (const cleanup of cleanups) cleanup();
  cleanups.clear();
  document.body.replaceChildren();
});

describe("useKeyPress", () => {
  it("fires once per press, in either case, and never on key repeat", () => {
    const { onPress } = makePress();

    press({ key: "q" });
    press({ key: "q", repeat: true });
    press({ key: "q", repeat: true });
    press({ key: "Q" });

    expect(onPress).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["meta", { metaKey: true }],
    ["control", { ctrlKey: true }],
    ["alt", { altKey: true }],
    ["shift", { shiftKey: true }],
  ])("ignores the key with %s held", (_label, modifiers) => {
    const { onPress } = makePress();

    press({ key: "q", ...modifiers });

    expect(onPress).not.toHaveBeenCalled();
  });

  it("ignores other keys", () => {
    const { onPress } = makePress();

    press({ key: "r" });
    window.dispatchEvent(new Event("keydown"));

    expect(onPress).not.toHaveBeenCalled();
  });

  it.each([
    ["an input", () => document.createElement("input")],
    ["a textarea", () => document.createElement("textarea")],
    [
      "the tiptap composer",
      () => {
        const composer = document.createElement("div");

        composer.className = "tiptap ProseMirror";

        return composer;
      },
    ],
  ])("ignores typing in %s", (_label, create) => {
    const { onPress } = makePress();
    const target = create();

    document.body.append(target);
    press({ key: "q" }, target);

    expect(onPress).not.toHaveBeenCalled();
  });

  it("ignores a press something else already handled", () => {
    const { onPress } = makePress();
    const button = document.createElement("button");

    document.body.append(button);
    button.addEventListener("keydown", (event) => event.preventDefault());
    press({ key: "q" }, button);

    expect(onPress).not.toHaveBeenCalled();
  });

  it("listens only while enabled", () => {
    const { onPress, state } = makePress(false);

    press({ key: "q" });
    state.enabled = true;
    flushSync();
    press({ key: "q" });
    state.enabled = false;
    flushSync();
    press({ key: "q" });

    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe("isStageKeyEvent", () => {
  it("matches the bare key outside editable targets", () => {
    const input = document.createElement("input");

    document.body.append(input);

    expect(isStageKeyEvent(new KeyboardEvent("keydown", { key: "Q" }), "q")).toBe(true);
    expect(isStageKeyEvent(new KeyboardEvent("keydown", { key: "q", ctrlKey: true }), "q")).toBe(
      false,
    );
    expect(isStageKeyEvent(new KeyboardEvent("keydown", { key: "w" }), "q")).toBe(false);

    const typed = new KeyboardEvent("keydown", { key: "q", bubbles: true });
    const seen: boolean[] = [];

    input.addEventListener("keydown", (event) => seen.push(isStageKeyEvent(event, "q")));
    input.dispatchEvent(typed);

    expect(seen).toEqual([false]);
  });
});

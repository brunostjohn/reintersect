import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KeyHold } from "./keyHold.svelte";

const cleanups = new Set<() => void>();

const makeHold = (initiallyEnabled = true) => {
  const state = $state({ enabled: initiallyEnabled });
  const onHold = vi.fn();
  const holder: { hold?: KeyHold } = {};
  const cleanup = $effect.root(() => {
    holder.hold = new KeyHold({ key: "r", enabled: () => state.enabled, onHold });
  });

  cleanups.add(cleanup);
  flushSync();

  if (!holder.hold) throw new Error("Expected a key hold");

  return { hold: holder.hold, onHold, state, cleanup };
};

const press = (init: KeyboardEventInit, target: EventTarget = window) =>
  target.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, ...init }));

const lift = (key = "r") => window.dispatchEvent(new KeyboardEvent("keyup", { key }));

afterEach(() => {
  for (const cleanup of cleanups) cleanup();
  cleanups.clear();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("KeyHold", () => {
  it("holds while the key is down and fires once per hold", () => {
    const { hold, onHold } = makeHold();

    press({ key: "r" });
    press({ key: "r", repeat: true });
    expect(hold.held).toBe(true);
    expect(onHold).toHaveBeenCalledTimes(1);

    lift();
    expect(hold.held).toBe(false);

    press({ key: "R" });
    expect(onHold).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["meta", { metaKey: true }],
    ["control", { ctrlKey: true }],
    ["alt", { altKey: true }],
    ["shift", { shiftKey: true }],
  ])("ignores the key with %s held", (_label, modifiers) => {
    const { hold, onHold } = makeHold();

    press({ key: "r", ...modifiers });

    expect(hold.held).toBe(false);
    expect(onHold).not.toHaveBeenCalled();
  });

  it("ignores other keys and events without a key", () => {
    const { hold } = makeHold();

    press({ key: "t" });
    window.dispatchEvent(new Event("keydown"));

    expect(hold.held).toBe(false);
  });

  it.each([
    ["an input", () => document.createElement("input")],
    ["a textarea", () => document.createElement("textarea")],
    [
      "a contenteditable child",
      () => {
        const editor = document.createElement("div");
        const paragraph = document.createElement("p");

        editor.setAttribute("contenteditable", "true");
        editor.append(paragraph);

        return paragraph;
      },
    ],
    [
      "the tiptap composer",
      () => {
        const composer = document.createElement("div");

        composer.className = "tiptap ProseMirror";

        return composer;
      },
    ],
  ])("ignores typing in %s", (_label, create) => {
    const { hold } = makeHold();
    const target = create();

    document.body.append(target.closest("[contenteditable]") ?? target);
    press({ key: "r" }, target);

    expect(hold.held).toBe(false);
  });

  it("releases on window blur and when the page hides", () => {
    const { hold } = makeHold();

    press({ key: "r" });
    window.dispatchEvent(new Event("blur"));
    expect(hold.held).toBe(false);

    press({ key: "r" });
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    expect(hold.held).toBe(false);
  });

  it("stops listening and releases when disabled", () => {
    const { hold, state, onHold } = makeHold();

    press({ key: "r" });
    state.enabled = false;
    flushSync();
    expect(hold.held).toBe(false);

    press({ key: "r" });
    expect(hold.held).toBe(false);
    expect(onHold).toHaveBeenCalledTimes(1);
  });

  it("does nothing until enabled", () => {
    const { hold, state } = makeHold(false);

    press({ key: "r" });
    expect(hold.held).toBe(false);

    state.enabled = true;
    flushSync();
    press({ key: "r" });
    expect(hold.held).toBe(true);
  });
});

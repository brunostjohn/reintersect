import { afterEach, describe, expect, it, vi } from "vitest";
import { dismissExpandedReply } from "./replyComposerExpansion";

const cleanups: (() => void)[] = [];

const mountComposer = async () => {
  const composer = document.createElement("div");
  composer.className = "composer-box";
  const editor = document.createElement("textarea");
  const inside = document.createElement("button");
  composer.append(editor, inside);

  const outside = document.createElement("button");
  document.body.append(composer, outside);

  const collapse = vi.fn();
  const collapseAndFocus = vi.fn();
  const cleanup = dismissExpandedReply({ element: editor, collapse, collapseAndFocus });
  cleanups.push(cleanup);
  await Promise.resolve();

  return { composer, editor, inside, outside, collapse, collapseAndFocus, cleanup };
};

const dispatchOutsideEvent = (target: Element, type: "pointerdown" | "focusin") =>
  target.dispatchEvent(
    type === "pointerdown"
      ? new PointerEvent(type, { bubbles: true })
      : new FocusEvent(type, { bubbles: true }),
  );

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("dismissExpandedReply", () => {
  it.each(["pointerdown", "focusin"] as const)("collapses on outside %s", async (type) => {
    const { outside, collapse } = await mountComposer();

    dispatchOutsideEvent(outside, type);

    expect(collapse).toHaveBeenCalledOnce();
  });

  it.each(["pointerdown", "focusin"] as const)("stays expanded for composer %s", async (type) => {
    const { inside, collapse } = await mountComposer();

    dispatchOutsideEvent(inside, type);

    expect(collapse).not.toHaveBeenCalled();
  });

  it.each([
    { label: "popover", attribute: "data-popover-content", value: "" },
    { label: "dropdown menu", attribute: "data-dropdown-menu-content", value: "" },
    { label: "dialog", attribute: "role", value: "dialog" },
    { label: "menu", attribute: "role", value: "menu" },
    { label: "listbox", attribute: "role", value: "listbox" },
    { label: "toolbar", attribute: "role", value: "toolbar" },
  ])("stays expanded for portaled $label events", async ({ attribute, value }) => {
    const { collapse } = await mountComposer();
    const overlay = document.createElement("div");
    const target = document.createElement("button");
    overlay.setAttribute(attribute, value);
    overlay.append(target);
    document.body.append(overlay);

    dispatchOutsideEvent(target, "pointerdown");
    dispatchOutsideEvent(target, "focusin");

    expect(collapse).not.toHaveBeenCalled();
  });

  it("ignores Escape when it was already prevented", async () => {
    const { editor, collapseAndFocus } = await mountComposer();
    const event = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    event.preventDefault();

    editor.dispatchEvent(event);

    expect(collapseAndFocus).not.toHaveBeenCalled();
  });

  it("ignores Escape during composition", async () => {
    const { editor, collapseAndFocus } = await mountComposer();

    editor.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        cancelable: true,
        isComposing: true,
      }),
    );

    expect(collapseAndFocus).not.toHaveBeenCalled();
  });

  it("ignores Escape outside the composer", async () => {
    const { outside, collapseAndFocus } = await mountComposer();
    const event = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });

    outside.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
    expect(collapseAndFocus).not.toHaveBeenCalled();
  });

  it("collapses and restores focus for Escape inside the composer", async () => {
    const { editor, collapseAndFocus } = await mountComposer();
    const event = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });

    editor.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(collapseAndFocus).toHaveBeenCalledOnce();
  });

  it("removes pointer, focus, and keyboard listeners on cleanup", async () => {
    const { editor, outside, collapse, collapseAndFocus, cleanup } = await mountComposer();
    cleanup();
    const event = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });

    dispatchOutsideEvent(outside, "pointerdown");
    dispatchOutsideEvent(outside, "focusin");
    editor.dispatchEvent(event);

    expect(collapse).not.toHaveBeenCalled();
    expect(collapseAndFocus).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });
});

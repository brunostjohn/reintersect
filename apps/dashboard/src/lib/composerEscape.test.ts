// @vitest-environment jsdom

import { Editor, Extension } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { afterEach, describe, expect, it, vi } from "vitest";
import { COMPOSER_ESCAPE_EVENT, composerEscape } from "$lib/composerEscape";

interface CreateEditorOptions {
  readonly onEscape?: () => boolean;
  readonly consumeFirst?: boolean;
}

const editors: Editor[] = [];

const consumesEscape = Extension.create({
  name: "consumesEscape",
  addKeyboardShortcuts() {
    return { Escape: () => true };
  },
});

const createEditor = ({ onEscape, consumeFirst = false }: CreateEditorOptions = {}) => {
  const host = document.createElement("div");
  const element = document.createElement("div");

  host.append(element);
  document.body.append(host);

  const editor = new Editor({
    content: "<p>Draft</p>",
    element,
    extensions: [StarterKit, ...(consumeFirst ? [consumesEscape] : []), composerEscape(onEscape)],
  });

  editors.push(editor);
  editor.commands.focus("end");

  const fellThrough = vi.fn();

  host.addEventListener(COMPOSER_ESCAPE_EVENT, fellThrough);

  return { editor, fellThrough };
};

const pressEscape = (editor: Editor) => {
  const event = new KeyboardEvent("keydown", {
    bubbles: true,
    cancelable: true,
    key: "Escape",
    keyCode: 27,
  });

  editor.view.dom.dispatchEvent(event);

  return event;
};

afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();

  document.body.replaceChildren();
});

describe("composerEscape", () => {
  it("tells the surrounding surface when nothing in the composer wanted Escape", () => {
    const { editor, fellThrough } = createEditor();

    pressEscape(editor);

    expect(fellThrough).toHaveBeenCalledOnce();
  });

  it("lets the composer peel its own layer first", () => {
    const onEscape = vi.fn(() => true);
    const { editor, fellThrough } = createEditor({ onEscape });

    const event = pressEscape(editor);

    expect(onEscape).toHaveBeenCalledOnce();
    expect(event.defaultPrevented).toBe(true);
    expect(fellThrough).not.toHaveBeenCalled();
  });

  it("falls through when the composer has no layer to peel", () => {
    const onEscape = vi.fn(() => false);
    const { editor, fellThrough } = createEditor({ onEscape });

    pressEscape(editor);

    expect(onEscape).toHaveBeenCalledOnce();
    expect(fellThrough).toHaveBeenCalledOnce();
  });

  it("runs after the editor's own Escape handlers, such as menus and selections", () => {
    const onEscape = vi.fn(() => true);
    const { editor, fellThrough } = createEditor({ onEscape, consumeFirst: true });

    pressEscape(editor);

    expect(onEscape).not.toHaveBeenCalled();
    expect(fellThrough).not.toHaveBeenCalled();
  });
});

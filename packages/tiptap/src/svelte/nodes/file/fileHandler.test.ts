// @vitest-environment jsdom

import { Editor } from "@tiptap/core";
import { Slice } from "@tiptap/pm/model";
import { StarterKit } from "@tiptap/starter-kit";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FileHandler } from "./fileHandler";

const editors: Editor[] = [];

const createDropEvent = (files: File[]) => {
  const event = new Event("drop", { bubbles: true, cancelable: true });
  Object.defineProperties(event, {
    clientX: { value: 0 },
    clientY: { value: 0 },
    dataTransfer: {
      value: {
        files,
      },
    },
  });
  return event as DragEvent;
};

const createEditor = (onDrop: (editor: Editor, files: File[], pos: number) => void) => {
  const editor = new Editor({
    extensions: [StarterKit, FileHandler.configure({ allowedMimeTypes: [], onDrop })],
    content: "<p>Text</p>",
  });
  editors.push(editor);

  const handleDrop = (event: DragEvent, moved: boolean) =>
    editor.view.someProp("handleDrop", (handler) =>
      handler(editor.view, event, Slice.empty, moved),
    ) ?? false;

  return { editor, handleDrop };
};

afterEach(() => {
  editors.splice(0).forEach((editor) => {
    editor.destroy();
  });
});

describe("file drop handling", () => {
  it("leaves internal node moves to ProseMirror", () => {
    const onDrop = vi.fn();
    const { handleDrop } = createEditor(onDrop);
    const event = createDropEvent([new File(["image"], "image.png", { type: "image/png" })]);

    const handled = handleDrop(event, true);

    expect(handled).toBe(false);
    expect(event.defaultPrevented).toBe(false);
    expect(onDrop).not.toHaveBeenCalled();
  });

  it("continues to upload files dropped from outside the editor", () => {
    const onDrop = vi.fn();
    const { editor, handleDrop } = createEditor(onDrop);
    const file = new File(["image"], "image.png", { type: "image/png" });
    const event = createDropEvent([file]);
    vi.spyOn(editor.view, "posAtCoords").mockReturnValue({ inside: -1, pos: 0 });

    const handled = handleDrop(event, false);

    expect(handled).toBe(true);
    expect(event.defaultPrevented).toBe(true);
    expect(onDrop).toHaveBeenCalledWith(editor, [file], 0);
  });
});

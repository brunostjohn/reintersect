import { Editor } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { afterEach, describe, expect, test, vi } from "vitest";
import { FileHandler } from "./fileHandler";

const editors: Editor[] = [];

const createFileList = (files: File[]): FileList =>
  Object.assign([...files], {
    item: (index: number) => files[index] ?? null,
  }) as unknown as FileList;

const createDropEvent = (files: File[]): DragEvent => {
  const event = new Event("drop", { cancelable: true }) as DragEvent;

  Object.defineProperties(event, {
    clientX: { value: 0 },
    clientY: { value: 0 },
  });

  Object.defineProperty(event, "dataTransfer", {
    value: {
      files: createFileList(files),
    },
  });

  return event;
};

describe("FileHandler", () => {
  afterEach(() => {
    for (const editor of editors) {
      editor.destroy();
    }
    editors.length = 0;
  });

  test("prevents default browser navigation for invalid file drops", () => {
    const onDrop = vi.fn();
    const onValidationError = vi.fn();
    const editor = new Editor({
      element: document.createElement("div"),
      extensions: [
        StarterKit,
        FileHandler.configure({
          allowedMimeTypes: ["image/png"],
          onDrop,
          onValidationError,
        }),
      ],
      content: "<p>Hello</p>",
    });
    editors.push(editor);

    editor.view.posAtCoords = vi.fn(() => ({ inside: -1, pos: 1 }));

    const file = new File(["not an image"], "notes.txt", { type: "text/plain" });
    const event = createDropEvent([file]);

    let handled = true;
    editor.view.someProp("handleDrop", (handleDrop) => {
      handled = handleDrop(editor.view, event, null, false);
      return true;
    });

    expect(handled).toBe(false);
    expect(event.defaultPrevented).toBe(true);
    expect(onDrop).not.toHaveBeenCalled();
    expect(onValidationError).toHaveBeenCalledWith([{ file, reason: "type" }]);
  });
});

// @vitest-environment jsdom

import { Editor } from "@tiptap/core";
import { NodeSelection } from "@tiptap/pm/state";
import { StarterKit } from "@tiptap/starter-kit";
import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { File } from "./fileNode";

const { interactiveFile } = vi.hoisted(() => ({
  interactiveFile: vi.fn<(anchor: unknown, props: Record<string, unknown>) => void>(),
}));

vi.mock("./components/InteractiveFile.svelte", () => ({
  default: interactiveFile,
}));

const editors: Array<{ editor: Editor; element: HTMLElement }> = [];

const createEditor = (attrs: Record<string, unknown> = {}) => {
  const element = document.createElement("div");
  document.body.appendChild(element);

  const editor = new Editor({
    element,
    extensions: [StarterKit, File.configure({ contexts: new Map() })],
    content: {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Before" }] },
        {
          type: "file",
          attrs: {
            id: "file-1",
            size: 1024,
            title: "report.pdf",
            type: "application/pdf",
            ...attrs,
          },
        },
        { type: "paragraph", content: [{ type: "text", text: "After" }] },
      ],
    },
  });
  editors.push({ editor, element });
  flushSync();

  const wrapper = element.querySelector<HTMLElement>("[data-node-view-wrapper]");
  if (!wrapper) throw new Error("File node-view wrapper not found");

  return { editor, nodeView: wrapper.parentElement as HTMLElement, wrapper };
};

afterEach(() => {
  interactiveFile.mockReset();
  editors.splice(0).forEach(({ editor, element }) => {
    editor.destroy();
    element.remove();
  });
});

describe("file node dragging", () => {
  it("renders the file node view as a draggable handle", () => {
    const { nodeView, wrapper } = createEditor();

    expect(nodeView.draggable).toBe(true);
    expect(wrapper.hasAttribute("data-drag-handle")).toBe(true);
  });

  it("selects the whole file node when dragging starts", () => {
    const { editor, wrapper } = createEditor();

    wrapper.dispatchEvent(new Event("dragstart", { bubbles: true, cancelable: true }));

    expect(editor.state.selection).toBeInstanceOf(NodeSelection);
    expect((editor.state.selection as NodeSelection).node.type.name).toBe("file");
  });
});

describe("file node preview", () => {
  it("hands the stored text preview to the file card", () => {
    createEditor({ preview: "first line\nsecond", title: "notes.txt", type: "text/plain" });

    expect(interactiveFile.mock.lastCall?.[1].preview).toBe("first line\nsecond");
  });
});

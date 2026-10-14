// @vitest-environment jsdom

import { Editor } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { expect, it, vi } from "vitest";
import { Image } from "./image";

const IMAGE_ATTRS = { id: "image-1", title: "photo.png", src: "https://example.com/photo.png" };

it("reports an image removed by a later step of a multi-step transaction", () => {
  const onImageRemoved = vi.fn();
  const editor = new Editor({
    content: {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "a" }] },
        { type: "image", attrs: IMAGE_ATTRS },
      ],
    },
    element: document.createElement("div"),
    extensions: [StarterKit, Image.configure({ onImageRemoved })],
  });

  try {
    const imagePos = editor.state.doc.child(0).nodeSize;
    const tr = editor.state.tr.insertText("a much longer opening line", 1);
    const mappedPos = tr.mapping.map(imagePos);

    tr.delete(mappedPos, mappedPos + 1);
    editor.view.dispatch(tr);

    expect(onImageRemoved).toHaveBeenCalledTimes(1);
    expect(onImageRemoved).toHaveBeenCalledWith(expect.objectContaining(IMAGE_ATTRS));
  } finally {
    editor.destroy();
  }
});

// @vitest-environment jsdom

import { Image as ImageNode } from "@reintersect/tiptap/isomorphic";
import { getUploadAssetIds } from "@reintersect/tiptap/isomorphic/contentHelpers";
import { Editor } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { afterEach, expect, it, vi } from "vitest";
import { analytics } from "$lib/analytics";
import { insertPickedGif } from "./insertPickedGif";

vi.mock("$lib/analytics", () => ({ analytics: { capture: vi.fn() } }));

const editors: Editor[] = [];
const gif = {
  id: 123,
  slug: "hello",
  title: "Hello",
  type: "gif" as const,
  file: {
    hd: { gif: { url: "https://static.klipy.com/hello.gif?token=keep", width: 400, height: 300 } },
    sm: { gif: { url: "https://static.klipy.com/small.gif", width: 200, height: 150 } },
  },
};

afterEach(() => {
  editors.splice(0).forEach((editor) => {
    editor.destroy();
  });
  vi.clearAllMocks();
});

it("inserts the original URL at the retained selection and captures one outcome", () => {
  const editor = new Editor({ extensions: [StarterKit, ImageNode], content: "<p>beforeafter</p>" });
  editors.push(editor);
  editor.commands.setTextSelection(7);

  expect(insertPickedGif(editor, gif)).toBe(true);
  expect(editor.getJSON().content).toMatchObject([
    { type: "paragraph", content: [{ text: "before" }] },
    { type: "image", attrs: { src: gif.file.hd.gif.url, alt: "Hello" } },
    { type: "paragraph", content: [{ text: "after" }] },
  ]);
  expect(analytics.capture).toHaveBeenCalledExactlyOnceWith("gif_inserted", { provider: "klipy" });
  editor.commands.undo();
  expect(editor.getText()).toBe("beforeafter");
});

it("inserts the GIF as an external image the server does not treat as an upload", () => {
  const editor = new Editor({ extensions: [StarterKit, ImageNode] });
  editors.push(editor);

  expect(insertPickedGif(editor, gif)).toBe(true);
  expect(getUploadAssetIds(editor.getJSON())).toEqual([]);
});

it("does not insert or report success in a read-only editor", () => {
  const editor = new Editor({ extensions: [StarterKit, ImageNode], editable: false });
  editors.push(editor);
  expect(insertPickedGif(editor, gif)).toBe(false);
  expect(analytics.capture).not.toHaveBeenCalled();
});

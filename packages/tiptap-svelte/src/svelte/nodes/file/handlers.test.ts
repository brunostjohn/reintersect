// @vitest-environment jsdom

import {
  File as FileNode,
  FilePlaceholder,
  Image,
  ImagePlaceholder,
} from "@reintersect/tiptap/isomorphic";
import { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { StarterKit } from "@tiptap/starter-kit";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { FileHandler } from "./fileHandler";
import { HandleFilePaste } from "./handlers";

vi.mock("#svelte/nodes/image/utils.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("#svelte/nodes/image/utils.ts")>()),
  blurhashImageFile: vi.fn().mockResolvedValue(undefined),
}));

const editors: Editor[] = [];

const createEditor = () => {
  const editor = new Editor({
    extensions: [StarterKit, FileNode, FilePlaceholder, Image, ImagePlaceholder, FileHandler],
    content: {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Before" }] }],
    },
  });
  editor.commands.setTextSelection(7);
  editors.push(editor);
  return editor;
};

const getBlock = (editor: Editor, type: string) =>
  editor.getJSON().content?.find((node) => node.type === type);

beforeAll(() => {
  Object.defineProperties(URL, {
    createObjectURL: { configurable: true, value: vi.fn(() => "blob:preview") },
    revokeObjectURL: { configurable: true, value: vi.fn() },
  });
});

afterEach(() => {
  editors.splice(0).forEach((editor) => {
    editor.destroy();
  });
});

afterAll(() => {
  Reflect.deleteProperty(URL, "createObjectURL");
  Reflect.deleteProperty(URL, "revokeObjectURL");
});

describe("file paste selection", () => {
  it("moves the cursor after an image placeholder and keeps it there after upload", async () => {
    const editor = createEditor();

    HandleFilePaste(editor, [new File(["image"], "image.png", { type: "image/png" })]);

    await vi.waitFor(() => expect(getBlock(editor, "imagePlaceholder")).toBeDefined());
    const placeholder = getBlock(editor, "imagePlaceholder");
    expect(editor.state.selection).toBeInstanceOf(TextSelection);
    expect(editor.state.selection.$from.parent.type.name).toBe("paragraph");
    expect(editor.getJSON().content?.map((node) => node.type)).toEqual([
      "paragraph",
      "imagePlaceholder",
      "paragraph",
    ]);

    editor.commands.replaceImagePlaceholder(placeholder?.attrs?.id, {
      id: "uploaded-image",
      title: "image.png",
      src: "uploaded-image",
    });
    editor.commands.insertContent("x");

    expect(getBlock(editor, "image")).toBeDefined();
    expect(editor.getJSON().content).toMatchObject([
      { type: "paragraph", content: [{ type: "text", text: "Before" }] },
      { type: "image" },
      { type: "paragraph", content: [{ type: "text", text: "x" }] },
    ]);
  });

  it("moves the cursor after a file placeholder and keeps it there after upload", async () => {
    const editor = createEditor();

    HandleFilePaste(editor, [new File(["document"], "report.pdf", { type: "application/pdf" })]);

    await vi.waitFor(() => expect(getBlock(editor, "filePlaceholder")).toBeDefined());
    const placeholder = getBlock(editor, "filePlaceholder");
    expect(editor.state.selection).toBeInstanceOf(TextSelection);
    expect(editor.state.selection.$from.parent.type.name).toBe("paragraph");
    expect(editor.getJSON().content?.map((node) => node.type)).toEqual([
      "paragraph",
      "filePlaceholder",
      "paragraph",
    ]);

    editor.commands.replaceFilePlaceholder(placeholder?.attrs?.id, {
      id: "uploaded-file",
      title: "report.pdf",
      type: "application/pdf",
      size: 8,
    });
    editor.commands.insertContent("x");

    expect(getBlock(editor, "file")).toBeDefined();
    expect(editor.getJSON().content).toMatchObject([
      { type: "paragraph", content: [{ type: "text", text: "Before" }] },
      { type: "file" },
      { type: "paragraph", content: [{ type: "text", text: "x" }] },
    ]);
  });
});

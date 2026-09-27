// @vitest-environment jsdom

import {
  File as FileNode,
  FilePlaceholder,
  Image,
  ImagePlaceholder,
  Video,
  VideoPlaceholder,
} from "@reintersect/tiptap/isomorphic";
import { Editor } from "@tiptap/core";
import { closeHistory } from "@tiptap/pm/history";
import { TextSelection } from "@tiptap/pm/state";
import { StarterKit } from "@tiptap/starter-kit";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { updateImageMetadata } from "#svelte/nodes/image/utils.ts";
import { FileHandler } from "./fileHandler";
import { HandleFileInsertion, HandleFilePaste, HandleFileValidationErrors } from "./handlers";

const { toastError } = vi.hoisted(() => ({ toastError: vi.fn() }));

vi.mock("svelte-sonner", () => ({ toast: { error: toastError } }));

vi.mock("@reintersect/ui/video-player", () => ({
  probeVideoFile: vi.fn(async () => ({
    durationMs: 4200,
    aspectRatio: "16:9",
    posterBlob: new Blob(["poster"], { type: "image/jpeg" }),
  })),
}));

const editors: Editor[] = [];

const createEditor = (fileHandler = FileHandler) => {
  const editor = new Editor({
    extensions: [
      StarterKit,
      FileNode,
      FilePlaceholder,
      Image,
      ImagePlaceholder,
      Video().baseNodeCreate(),
      VideoPlaceholder,
      fileHandler,
    ],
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
  it.each(["wheel", "beforeinput", "pointerdown"])(
    "reveals paste sizing only until %s interrupts it",
    (event) => {
      const frames: FrameRequestCallback[] = [];
      const frame = vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
        frames.push(callback);
        return frames.length;
      });
      const editor = createEditor();
      const scroll = vi.fn(() => true);
      editor.setOptions({ editorProps: { handleScrollToSelection: scroll } });
      document.body.append(editor.view.dom);
      editor.view.dom.focus();
      expect(editor.isFocused).toBe(true);
      HandleFilePaste(editor, [new File(["image"], "image.png", { type: "image/png" })]);
      expect(scroll).not.toHaveBeenCalled();
      frames.splice(0).forEach((callback) => {
        callback(0);
      });
      expect(scroll).toHaveBeenCalledTimes(1);
      const position = editor.state.doc.content.content[0].nodeSize;
      updateImageMetadata({
        editor,
        getPos: () => position,
        attributes: { width: 800, height: 600 },
      });
      frames.splice(0).forEach((callback) => {
        callback(0);
      });
      expect(scroll).toHaveBeenCalledTimes(2);
      document.dispatchEvent(new Event(event));
      updateImageMetadata({
        editor,
        getPos: () => position,
        attributes: { width: 900, height: 700 },
      });
      frames.splice(0).forEach((callback) => {
        callback(0);
      });
      expect(scroll).toHaveBeenCalledTimes(2);
      frame.mockRestore();
      editor.view.dom.remove();
    },
  );

  it.each([
    ["image/png", "imagePlaceholder"],
    ["application/pdf", "filePlaceholder"],
  ])("pastes %s at the cursor in the middle of a post", (type, placeholderType) => {
    const editor = createEditor();
    editor.commands.setContent("<p>BeforeAfter</p><p>Last paragraph</p>");
    editor.commands.setTextSelection(7);

    HandleFilePaste(editor, [new File(["bytes"], "attachment", { type })]);

    expect(editor.getJSON().content).toMatchObject([
      { type: "paragraph", content: [{ text: "Before" }] },
      { type: placeholderType },
      { type: "paragraph", content: [{ text: "After" }] },
      { type: "paragraph", content: [{ text: "Last paragraph" }] },
    ]);
    editor.commands.insertContent("typed ");
    expect(editor.getText()).toContain("typed After");
  });

  it("replaces selected text and preserves multiple-image order", () => {
    const editor = createEditor();
    editor.commands.setContent("<p>BeforeREPLACEAfter</p><p>Last paragraph</p>");
    editor.commands.setTextSelection({ from: 7, to: 14 });

    HandleFilePaste(editor, [
      new File(["first"], "first.gif", { type: "image/gif" }),
      new File(["second"], "second.png", { type: "image/png" }),
    ]);

    expect(editor.getJSON().content).toMatchObject([
      { type: "paragraph", content: [{ text: "Before" }] },
      { type: "imagePlaceholder", attrs: { title: "first.gif" } },
      { type: "imagePlaceholder", attrs: { title: "second.png" } },
      { type: "paragraph", content: [{ text: "After" }] },
      { type: "paragraph", content: [{ text: "Last paragraph" }] },
    ]);
  });

  it("keeps explicit drop positions independent of the cursor", () => {
    const editor = createEditor();
    editor.commands.setContent("<p>BeforeAfter</p><p>Last paragraph</p>");
    editor.commands.setTextSelection(editor.state.doc.content.size - 1);

    HandleFileInsertion(editor, [new File(["image"], "image.png", { type: "image/png" })], 7);

    expect(editor.getJSON().content).toMatchObject([
      { type: "paragraph", content: [{ text: "Before" }] },
      { type: "imagePlaceholder" },
      { type: "paragraph", content: [{ text: "After" }] },
      { type: "paragraph", content: [{ text: "Last paragraph" }] },
    ]);
  });

  it.each(["image", "file"])(
    "undo removes a completed %s upload and redo restores the final node",
    (kind) => {
      const editor = createEditor();
      const original = editor.getJSON();
      const type = kind === "image" ? "image/png" : "application/pdf";
      HandleFilePaste(editor, [new File(["bytes"], "attachment", { type })]);
      const placeholder = getBlock(editor, `${kind}Placeholder`);
      editor.view.dispatch(closeHistory(editor.state.tr));
      if (kind === "image") {
        const position = editor.state.doc.content.content[0].nodeSize;
        updateImageMetadata({
          editor,
          getPos: () => position,
          attributes: { width: 800, height: 600 },
        });
        editor.view.dispatch(closeHistory(editor.state.tr));
      }

      if (kind === "image") {
        editor.commands.replaceImagePlaceholder(placeholder?.attrs?.id, {
          id: "uploaded",
          title: "attachment",
          src: "uploaded",
        });
      } else {
        editor.commands.replaceFilePlaceholder(placeholder?.attrs?.id, {
          id: "uploaded",
          title: "attachment",
          type,
          size: 5,
        });
      }
      expect(getBlock(editor, kind)).toBeDefined();
      editor.commands.undo();
      expect(editor.getJSON()).toEqual(original);
      editor.commands.redo();
      expect(getBlock(editor, kind)?.attrs?.id).toBe("uploaded");
      expect(getBlock(editor, `${kind}Placeholder`)).toBeUndefined();
    },
  );

  it("inserts an image placeholder synchronously and keeps the cursor after it through upload", () => {
    const editor = createEditor();

    HandleFilePaste(editor, [new File(["image"], "image.png", { type: "image/png" })]);

    expect(getBlock(editor, "imagePlaceholder")).toBeDefined();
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

  it("inserts a file placeholder for a file the browser gives no MIME type", async () => {
    const editor = createEditor();

    HandleFilePaste(editor, [new File(["export {}"], "main.ts", { type: "" })]);

    await vi.waitFor(() => expect(getBlock(editor, "filePlaceholder")).toBeDefined());
    expect(getBlock(editor, "filePlaceholder")?.attrs).toMatchObject({
      title: "main.ts",
      type: "",
    });
  });

  it("routes a video file to a video placeholder with its probed metadata", async () => {
    const editor = createEditor();
    const file = new File(["video"], "demo.mp4", { type: "video/mp4" });

    HandleFilePaste(editor, [file]);

    await vi.waitFor(() => expect(getBlock(editor, "videoPlaceholder")).toBeDefined());
    const placeholder = getBlock(editor, "videoPlaceholder");
    expect(getBlock(editor, "filePlaceholder")).toBeUndefined();
    expect(placeholder?.attrs).toMatchObject({
      title: "demo.mp4",
      type: "video/mp4",
      size: 5,
      durationMs: 4200,
      aspectRatio: "16:9",
      previewUrl: "blob:preview",
    });
    expect(editor.storage.fileHandler.pendingFiles.get(placeholder?.attrs?.id)).toBe(file);
  });

  it("tags a video dropped into a comments editor with the comments surface", async () => {
    const editor = createEditor(FileHandler.configure({ surface: "comments" }));

    HandleFileInsertion(editor, [new File(["video"], "demo.mp4", { type: "video/mp4" })], 7);

    await vi.waitFor(() => expect(getBlock(editor, "videoPlaceholder")).toBeDefined());
    expect(editor.storage.fileHandler.surface).toBe("comments");
  });

  it("falls back to the unknown surface when no preset sets one", () => {
    expect(createEditor().storage.fileHandler.surface).toBe("unknown");
  });
});

describe("file validation errors", () => {
  it("explains each rejection instead of showing the raw reason", () => {
    const video = new File(["video"], "long.mp4", { type: "video/mp4" });
    const document = new File(["pdf"], "scan.pdf", { type: "application/pdf" });
    const archive = new File(["zip"], "bundle.zip", { type: "application/zip" });
    toastError.mockClear();

    HandleFileValidationErrors([
      { file: video, reason: "size" },
      { file: document, reason: "size" },
      { file: archive, reason: "type" },
      { file: "data:image/png;base64,", reason: "invalidBase64" },
    ]);

    expect(toastError.mock.calls).toEqual([
      [
        "file validation error",
        { position: "bottom-right", description: "Videos must be 2 GB or smaller." },
      ],
      [
        "file validation error",
        { position: "bottom-right", description: "That file is too large." },
      ],
      [
        "file validation error",
        { position: "bottom-right", description: "That file type isn't supported." },
      ],
      [
        "file validation error",
        { position: "bottom-right", description: "That file couldn't be read." },
      ],
    ]);
  });
});

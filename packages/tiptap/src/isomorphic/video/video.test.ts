// @vitest-environment jsdom

import type { JSONContent } from "@tiptap/core";
import { Editor, getSchema } from "@tiptap/core";
import { generateHTML, generateJSON } from "@tiptap/html/server";
import { closeHistory } from "@tiptap/pm/history";
import { StarterKit } from "@tiptap/starter-kit";
import { afterEach, describe, expect, it } from "vitest";
import { makeVideoMomentNode } from "./attrs.ts";
import { Video } from "./video.ts";
import { VideoMoment } from "./videoMoment.ts";
import { VideoPlaceholder } from "./videoPlaceholder.ts";

const videoMoment = VideoMoment();
const extensions = [
  StarterKit,
  Video().baseNodeCreate(),
  VideoPlaceholder,
  videoMoment.baseNodeCreate(),
];

const videoAttrs = {
  id: "upload-1",
  title: "Launch walkthrough",
  size: 1_048_576,
  type: "video/mp4",
  durationMs: 83_000,
  aspectRatio: "16:9",
};

const momentAttrs = { assetId: "upload-1", timeMs: 83_000, label: 'the "pricing" slide [v2]' };

const doc = (...content: JSONContent[]) => ({ type: "doc", content });

const paragraph = (...content: JSONContent[]) => ({ type: "paragraph", content });

const editors: Editor[] = [];

afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
});

const createEditor = (content: JSONContent) => {
  const element = document.createElement("div");
  document.body.appendChild(element);
  const editor = new Editor({ element, extensions, content });
  editors.push(editor);

  return editor;
};

const nodeNames = (editor: Editor) => {
  const names: string[] = [];
  editor.state.doc.descendants((node) => {
    names.push(node.type.name);
  });

  return names;
};

describe("video node", () => {
  it("round-trips through HTML with its mime type apart from the node type", () => {
    const content = doc({ type: "video", attrs: videoAttrs });
    const html = generateHTML(content, extensions);

    expect(html).toContain('data-type="video"');
    expect(html).toContain('data-mime-type="video/mp4"');
    expect(html).toContain("▶ Launch walkthrough (1:23)");
    expect(generateJSON(html, extensions)).toEqual(content);
  });

  it("round-trips a video whose duration and aspect ratio are unknown", () => {
    const content = doc({
      type: "video",
      attrs: { ...videoAttrs, durationMs: null, aspectRatio: null },
    });

    expect(generateJSON(generateHTML(content, extensions), extensions)).toEqual(content);
  });

  it("drops a video element whose attributes do not decode", () => {
    const html =
      '<div data-type="video" data-id="upload-1" data-title="x" data-size="1" data-mime-type="image/png"></div>';

    expect(generateJSON(html, extensions)).toEqual(doc({ type: "paragraph" }));
  });

  it("reads as its title and duration in plain text", () => {
    const editor = createEditor(doc({ type: "video", attrs: videoAttrs }));

    expect(editor.getText()).toBe("▶ Launch walkthrough (1:23)");
  });

  it("inserts through setVideo", () => {
    const editor = createEditor(doc(paragraph()));

    editor.commands.setVideo(videoAttrs);

    expect(editor.getJSON().content).toContainEqual({ type: "video", attrs: videoAttrs });
  });
});

describe("videoMoment node", () => {
  const content = doc(paragraph({ type: "text", text: "See " }, makeVideoMomentNode(momentAttrs)));

  it("round-trips through HTML with a numeric time", () => {
    const html = generateHTML(content, extensions);

    expect(html).toContain('data-type="videoMoment"');
    expect(html).toContain('data-time-ms="83000"');
    expect(generateJSON(html, extensions)).toEqual(content);
  });

  it("keeps only the text of a moment element whose time is not a number", () => {
    const html =
      '<p><span data-type="videoMoment" data-asset-id="upload-1" data-time-ms="soon" data-label="x">x</span></p>';

    expect(generateJSON(html, extensions)).toEqual(doc(paragraph({ type: "text", text: "x" })));
  });

  it("reads as its timestamp and label in plain text", () => {
    const editor = createEditor(content);

    expect(editor.getText()).toBe('See ▶ 1:23 the "pricing" slide [v2]');
  });

  it("round-trips through its markdown shortcode", () => {
    const { renderMarkdown, markdownTokenizer, parseMarkdown } = videoMoment.options;
    const markdown = renderMarkdown?.(
      { type: "videoMoment", attrs: momentAttrs } as never,
      {} as never,
      {} as never,
    );
    const token = markdownTokenizer?.tokenize(String(markdown), [], {} as never);

    expect(markdown).toBe(
      '[videoMoment assetId="upload-1" timeMs="83000" label="the %22pricing%22 slide [v2%5D"]',
    );
    expect(token?.attributes).toEqual(momentAttrs);
    expect(
      parseMarkdown?.(
        token as never,
        {
          createNode: (type: string, attrs: unknown) => ({ type, attrs }),
        } as never,
      ),
    ).toEqual({ type: "videoMoment", attrs: momentAttrs });
  });

  it("selects the moment on the first Backspace and deletes it on the second", () => {
    const editor = createEditor(
      doc(paragraph({ type: "text", text: "See " }, makeVideoMomentNode(momentAttrs))),
    );
    const pressBackspace = () =>
      editor.view.dom.dispatchEvent(
        new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "Backspace" }),
      );

    editor.commands.setTextSelection(editor.state.doc.content.size - 1);
    pressBackspace();

    expect(nodeNames(editor)).toContain("videoMoment");
    expect(editor.state.selection.toJSON()).toMatchObject({ type: "node" });

    pressBackspace();

    expect(nodeNames(editor)).not.toContain("videoMoment");
  });
});

describe("videoPlaceholder node", () => {
  const placeholderAttrs = {
    id: "placeholder-1",
    title: "Launch walkthrough",
    type: "video/mp4",
    size: 1_048_576,
    durationMs: 83_000,
    aspectRatio: "16:9",
    previewUrl: "blob:local-preview",
  };

  it("never writes the preview URL into HTML", () => {
    const content = doc({ type: "videoPlaceholder", attrs: placeholderAttrs });
    const html = generateHTML(content, extensions);

    expect(html).not.toContain("blob:");
    expect(generateJSON(html, extensions)).toEqual(
      doc({ type: "videoPlaceholder", attrs: { ...placeholderAttrs, previewUrl: "" } }),
    );
  });

  it("replaces the placeholder with the uploaded video", () => {
    const editor = createEditor(doc(paragraph()));

    editor.commands.setVideoPlaceholder(placeholderAttrs);

    expect(nodeNames(editor)).toContain("videoPlaceholder");
    expect(editor.commands.replaceVideoPlaceholder("placeholder-1", videoAttrs)).toBe(true);
    expect(nodeNames(editor)).not.toContain("videoPlaceholder");
    expect(editor.getJSON().content).toContainEqual({ type: "video", attrs: videoAttrs });
  });

  it("keeps the upload swap out of undo history so undo never restores the placeholder", () => {
    const editor = createEditor(doc(paragraph()));

    editor.commands.setVideoPlaceholder(placeholderAttrs);
    editor.view.dispatch(closeHistory(editor.state.tr));
    editor.commands.replaceVideoPlaceholder("placeholder-1", videoAttrs);
    editor.commands.undo();

    expect(nodeNames(editor)).not.toContain("videoPlaceholder");
  });

  it("deletes only the named placeholder", () => {
    const editor = createEditor(
      doc(
        { type: "videoPlaceholder", attrs: placeholderAttrs },
        { type: "videoPlaceholder", attrs: { ...placeholderAttrs, id: "placeholder-2" } },
      ),
    );

    expect(editor.commands.deleteVideoPlaceholder("missing")).toBe(false);
    expect(editor.commands.deleteVideoPlaceholder("placeholder-1")).toBe(true);
    expect(editor.getJSON().content?.filter((node) => node.type === "videoPlaceholder")).toEqual([
      { type: "videoPlaceholder", attrs: { ...placeholderAttrs, id: "placeholder-2" } },
    ]);
  });

  it("builds a schema with every video node", () => {
    const schema = getSchema(extensions);

    expect(schema.nodes.video?.spec.atom).toBe(true);
    expect(schema.nodes.videoMoment?.spec.inline).toBe(true);
    expect(schema.nodes.videoPlaceholder?.spec.atom).toBe(true);
  });
});

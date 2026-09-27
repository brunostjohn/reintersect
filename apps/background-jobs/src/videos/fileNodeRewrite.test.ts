import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { validateTiptapDocument } from "@reintersect/tiptap/isomorphic/validators";
import { Effect, Option } from "effect";
import { rewriteVideoFileNodes } from "#videos/fileNodeRewrite";

const UPLOAD = {
  id: "upload-video",
  fileName: "standup.mp4",
  fileSize: 4096,
  mimeType: "video/mp4",
};

const paragraph = (text: string): JSONContent => ({
  type: "paragraph",
  content: [{ type: "text", text }],
});

const fileNode = (id: string, title: string, type = "video/mp4"): JSONContent => ({
  type: "file",
  attrs: { id, title, size: 4096, type },
});

const doc = (...content: ReadonlyArray<JSONContent>): JSONContent => ({
  type: "doc",
  content: [...content],
});

const videoNode = (title: string): JSONContent => ({
  type: "video",
  attrs: {
    id: UPLOAD.id,
    title,
    size: UPLOAD.fileSize,
    type: UPLOAD.mimeType,
    durationMs: null,
    aspectRatio: null,
  },
});

describe("rewriteVideoFileNodes", () => {
  it("replaces a block file node with a video node in place", () => {
    const document = doc(
      paragraph("Before"),
      fileNode(UPLOAD.id, "Standup recording"),
      paragraph("After"),
    );

    expect(rewriteVideoFileNodes({ document, upload: UPLOAD })).toEqual(
      Option.some(doc(paragraph("Before"), videoNode("Standup recording"), paragraph("After"))),
    );
  });

  it("rewrites file nodes nested inside list items", () => {
    const document = doc({
      type: "bulletList",
      content: [{ type: "listItem", content: [paragraph("Clip"), fileNode(UPLOAD.id, "Clip")] }],
    });

    expect(rewriteVideoFileNodes({ document, upload: UPLOAD })).toEqual(
      Option.some(
        doc({
          type: "bulletList",
          content: [{ type: "listItem", content: [paragraph("Clip"), videoNode("Clip")] }],
        }),
      ),
    );
  });

  it("falls back to the upload file name when the file node has no title", () => {
    const document = doc(fileNode(UPLOAD.id, ""));

    expect(rewriteVideoFileNodes({ document, upload: UPLOAD })).toEqual(
      Option.some(doc(videoNode(UPLOAD.fileName))),
    );
  });

  it("leaves file nodes for other uploads untouched", () => {
    const other = fileNode("upload-image", "diagram.png", "image/png");
    const document = doc(other, fileNode(UPLOAD.id, "Standup recording"));

    expect(rewriteVideoFileNodes({ document, upload: UPLOAD })).toEqual(
      Option.some(doc(other, videoNode("Standup recording"))),
    );
  });

  it("returns none when the document holds no file node for the upload", () => {
    const document = doc(paragraph("Nothing here"), videoNode("Standup recording"));

    expect(rewriteVideoFileNodes({ document, upload: UPLOAD })).toEqual(Option.none());
  });

  it.effect("produces documents that pass the post and message validators", () =>
    Effect.gen(function* () {
      const document = doc(paragraph("Before"), fileNode(UPLOAD.id, "Standup recording"));
      const rewritten = Option.getOrThrow(rewriteVideoFileNodes({ document, upload: UPLOAD }));

      expect(yield* validateTiptapDocument({ type: "posts", document: rewritten })).toEqual(
        rewritten,
      );
      expect(yield* validateTiptapDocument({ type: "messages", document: rewritten })).toEqual(
        rewritten,
      );
    }),
  );
});

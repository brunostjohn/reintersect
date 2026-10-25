import { describe, expect, it } from "vitest";
import {
  fileUploadNode,
  imageUploadNode,
  isLongText,
  LONG_TEXT_ATTACHMENT_MIN_CHARS,
  summarizeLongText,
  videoUploadNode,
  voiceUploadNode,
} from "./chatUploadNodes";

const UPLOADED = {
  id: "upload-1",
  fileName: "launch-board.png",
  mimeType: "image/png",
  fileSize: 2048,
};

describe("upload nodes", () => {
  it("points an image node at its upload", () => {
    expect(imageUploadNode(UPLOADED)).toEqual({
      type: "image",
      attrs: {
        id: "upload-1",
        src: "upload-1",
        title: "launch-board.png",
        alt: "launch-board.png",
      },
    });
  });

  it("carries the file's type, size, pages and preview", () => {
    const node = fileUploadNode(
      { ...UPLOADED, fileName: "notes.txt", mimeType: "text/plain" },
      { pages: null, preview: "Launch retro" },
    );

    expect(node).toEqual({
      type: "file",
      attrs: {
        id: "upload-1",
        title: "notes.txt",
        type: "text/plain",
        size: 2048,
        pages: null,
        preview: "Launch retro",
      },
    });
  });

  it("wraps finished video attributes", () => {
    const attrs = {
      id: "upload-video",
      title: "standup.mp4",
      size: 4096,
      type: "video/mp4",
      durationMs: 12_000,
      aspectRatio: "16:9",
    };

    expect(videoUploadNode(attrs)).toEqual({ type: "video", attrs });
  });

  it("carries a recorded memo's waveform and duration on its voice memo node", () => {
    const recording = { durationMs: 42_000, peaks: [0, 0.5, 1], mimeType: "audio/webm" };

    expect(voiceUploadNode({ id: "upload-voice", fileSize: 250_000 }, recording)).toEqual({
      type: "voiceMemo",
      attrs: { id: "upload-voice", size: 250_000, ...recording },
    });
  });
});

describe("long text", () => {
  it("turns text into a document from the threshold up", () => {
    expect(isLongText("a".repeat(LONG_TEXT_ATTACHMENT_MIN_CHARS - 1))).toBe(false);
    expect(isLongText("a".repeat(LONG_TEXT_ATTACHMENT_MIN_CHARS))).toBe(true);
  });

  it("names the document after its first line and counts every line", () => {
    expect(summarizeLongText("\n  Launch retro  \n- shipped late\r\n- support tickets")).toEqual({
      excerpt: "Launch retro",
      lineCount: 4,
    });
  });

  it("shortens a very long first line", () => {
    const { excerpt } = summarizeLongText("x".repeat(200));

    expect(excerpt).toBe(`${"x".repeat(120)}…`);
  });
});

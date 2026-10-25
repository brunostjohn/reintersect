import type { JSONContent } from "@tiptap/core";
import type { TrayFileSource } from "./rowContent";
import type { AttachmentTrayItem } from "./types";
import { plainTextFromContent } from "@reintersect/tiptap/isomorphic/plainText";
import { describe, expect, it } from "vitest";
import {
  DOC_EXCERPT_MAX_LENGTH,
  isGifContent,
  messageContent,
  trayItems,
  uploadOrder,
  uploadPreview,
  withoutUploads,
} from "./rowContent";

const text = (value: string): JSONContent => ({
  type: "paragraph",
  content: [{ type: "text", text: value }],
});

const doc = (...content: JSONContent[]): JSONContent => ({ type: "doc", content });

const file = (id: string, mimeType: string): TrayFileSource => ({
  id,
  fileName: `${id}.bin`,
  mimeType,
  fileSize: 1024,
  objectUrl: `uploads/${id}`,
  width: null,
  height: null,
  blurhash: null,
  pageCount: null,
  renderedPageCount: 0,
  imageAnimated: null,
});

const MESSAGE = doc(
  text("here's the new pricing table"),
  { type: "image", attrs: { id: "upload-2", src: "blob:2" } },
  { type: "file", attrs: { id: "upload-1", title: "notes.txt" } },
);

const trayItemId = (item: AttachmentTrayItem) =>
  item.kind === "voice" ? item.attrs.id : item.view.fileUploadId;

const VOICE_MEMO = {
  id: "upload-voice",
  durationMs: 42_000,
  peaks: [0.5, 1],
  mimeType: "audio/webm",
  size: 2048,
};

describe("uploadOrder", () => {
  it("lists upload ids in the order the nodes appear", () => {
    expect(uploadOrder(MESSAGE)).toStrictEqual(["upload-2", "upload-1"]);
  });
});

describe("withoutUploads", () => {
  it("strips upload nodes and keeps the words", () => {
    expect(withoutUploads(MESSAGE)).toStrictEqual(doc(text("here's the new pricing table")));
  });

  it("keeps an image that isn't an upload", () => {
    const gif = doc({ type: "image", attrs: { id: null, src: "https://static.klipy.com/a.gif" } });

    expect(withoutUploads(gif)).toStrictEqual(gif);
  });
});

describe("isGifContent", () => {
  it("is a gif when the only block is a picked image", () => {
    expect(
      isGifContent(
        doc(
          { type: "image", attrs: { src: "https://static.klipy.com/a.gif" } },
          { type: "paragraph" },
        ),
      ),
    ).toBe(true);
  });

  it("is not a gif when the image is an upload or has words beside it", () => {
    expect(isGifContent(doc({ type: "image", attrs: { id: "upload-1" } }))).toBe(false);
    expect(isGifContent(doc(text("lol"), { type: "image", attrs: { src: "x.gif" } }))).toBe(false);
    expect(isGifContent(doc())).toBe(false);
  });
});

describe("trayItems", () => {
  it("orders by the content, keeps unreferenced files last and reads text files as docs", () => {
    const items = trayItems({
      attachments: [
        file("upload-1", "text/plain"),
        file("upload-3", "application/pdf"),
        file("upload-2", "image/png"),
      ],
      content: MESSAGE,
    });

    expect(items.map((item) => [item.kind, trayItemId(item)])).toStrictEqual([
      ["media", "upload-2"],
      ["doc", "upload-1"],
      ["file", "upload-3"],
    ]);
  });

  it("reads a long paste's first lines from its file node", () => {
    const pasted = doc({
      type: "file",
      attrs: {
        id: "upload-5",
        title: "maker-comment.txt",
        preview: "  We built Reintersect because  ",
      },
    });
    const [item] = trayItems({ attachments: [file("upload-5", "text/plain")], content: pasted });

    expect(item).toMatchObject({ kind: "doc", excerpt: "We built Reintersect because" });
  });

  it("can't download a file that hasn't finished uploading", () => {
    const [item] = trayItems({
      attachments: [{ ...file("upload-4", "image/jpeg"), objectUrl: "unfinished/upload-4" }],
      content: doc(),
    });

    expect(item).toMatchObject({ view: { downloadable: false } });
  });

  it("lifts each voice memo out of the files once and skips malformed memo nodes", () => {
    const items = trayItems({
      attachments: [file("upload-voice", "audio/webm"), file("upload-3", "application/pdf")],
      content: doc(
        { type: "voiceMemo", attrs: VOICE_MEMO },
        { type: "voiceMemo", attrs: VOICE_MEMO },
        { type: "voiceMemo", attrs: { ...VOICE_MEMO, id: "" } },
      ),
    });

    expect(items.map((item) => [item.kind, trayItemId(item)])).toStrictEqual([
      ["voice", "upload-voice"],
      ["file", "upload-3"],
    ]);
  });

  it("paints a voice memo from its node before the upload links to the message", () => {
    expect(
      trayItems({ attachments: [], content: doc({ type: "voiceMemo", attrs: VOICE_MEMO }) }),
    ).toStrictEqual([{ kind: "voice", attrs: VOICE_MEMO }]);
  });

  it("carries the preloaded memo row, or null while the server hasn't written it yet", () => {
    const content = doc({ type: "voiceMemo", attrs: VOICE_MEMO });
    const memo = {
      id: "memo-1",
      fileUploadId: "upload-voice",
      senderMemberId: "member-1",
      durationMs: 42_000,
      status: "ready" as const,
      summary: null,
      speakers: [],
      segments: [],
    };

    expect(trayItems({ attachments: [], content, voiceMemos: [memo] })).toStrictEqual([
      { kind: "voice", attrs: VOICE_MEMO, memo },
    ]);
    expect(
      trayItems({ attachments: [], content, voiceMemos: [{ ...memo, fileUploadId: "other" }] }),
    ).toStrictEqual([{ kind: "voice", attrs: VOICE_MEMO, memo: null }]);
  });
});

describe("uploadPreview", () => {
  it("caps the excerpt and ignores missing or blank previews", () => {
    const long = "x".repeat(DOC_EXCERPT_MAX_LENGTH + 50);
    const content = doc(
      { type: "file", attrs: { id: "long", preview: long } },
      { type: "file", attrs: { id: "blank", preview: "   " } },
      { type: "file", attrs: { id: "none" } },
    );

    expect(uploadPreview(content, "long")).toHaveLength(DOC_EXCERPT_MAX_LENGTH);
    expect(uploadPreview(content, "blank")).toBeNull();
    expect(uploadPreview(content, "none")).toBeNull();
    expect(uploadPreview(content, "missing")).toBeNull();
  });
});

describe("messageContent", () => {
  it("decodes one JSON value once and serves the same document after that", () => {
    const stored = doc(text("Shipping the demo video today"));
    const first = messageContent(stored);

    expect(first).not.toBe(stored);
    expect(messageContent(stored)).toBe(first);
    expect(plainTextFromContent(first)).toBe("Shipping the demo video today");
  });

  it("decodes an edited message fresh because the edit stores a new JSON value", () => {
    const stored = doc(text("Shipping the demo video today"));
    const before = messageContent(stored);
    const edited = doc(text("Shipping the demo video tomorrow"));

    expect(messageContent(edited)).not.toBe(before);
    expect(plainTextFromContent(messageContent(edited))).toBe("Shipping the demo video tomorrow");
    expect(messageContent(stored)).toBe(before);
  });

  it("falls back to an empty document for content that is not JSON", () => {
    expect(messageContent(null)).toEqual({ type: "doc", content: [] });
    expect(messageContent("plain text")).toEqual({ type: "doc", content: [] });
  });
});

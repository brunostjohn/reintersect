import { describe, expect, it } from "vitest";
import { agentDocToMarkdown } from "#ai/agentDocToMarkdown";
import { MESSAGE_ATTACHMENTS_SELECT, withMessageAttachments } from "./messageAttachments";

const IMAGE = { id: "image-1", fileName: "Screenshot.png", mimeType: "image/png" };
const FILE = { id: "file-1", fileName: "spec.pdf", mimeType: "application/pdf" };
const VIDEO = { id: "video-1", fileName: "demo.mp4", mimeType: "video/mp4" };
const EMPTY = { type: "doc", content: [] };

describe("withMessageAttachments", () => {
  it("includes image, file and video markers on attachment-only messages", () => {
    const document = withMessageAttachments({ content: EMPTY, attachments: [IMAGE, FILE, VIDEO] });

    expect(agentDocToMarkdown(document)).toBe(
      '<Image assetId="image-1" title="Screenshot.png" />\n\n<FileDownload attachmentId="file-1" label="spec.pdf" />\n\n<Video assetId="video-1" />',
    );
    expect(EMPTY.content).toEqual([]);
  });

  it("preserves the body and deduplicates embedded and relational attachments", () => {
    const document = withMessageAttachments({
      content: {
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "What is wrong here?" }] },
          { type: "image", attrs: { id: IMAGE.id, title: IMAGE.fileName } },
        ],
      },
      attachments: [IMAGE, FILE, FILE],
    });

    expect(agentDocToMarkdown(document)).toBe(
      'What is wrong here?\n\n<Image assetId="image-1" title="Screenshot.png" />\n\n<FileDownload attachmentId="file-1" label="spec.pdf" />',
    );
  });

  it("keeps source code with a video MIME type as a file", () => {
    const document = withMessageAttachments({
      content: EMPTY,
      attachments: [{ id: "code-1", fileName: "main.ts", mimeType: "video/mp2t" }],
    });

    expect(agentDocToMarkdown(document)).toBe(
      '<FileDownload attachmentId="code-1" label="main.ts" />',
    );
  });

  it("keeps legacy documents unchanged when there are no relational attachments", () => {
    expect(withMessageAttachments({ content: EMPTY })).toEqual(EMPTY);
  });

  it("does not repeat a voice memo's audio upload as a file", () => {
    const memo = { id: "memo-1", fileName: "memo.webm", mimeType: "audio/webm" };
    const node = {
      type: "voiceMemo",
      attrs: { id: memo.id, durationMs: 4000, peaks: [], mimeType: memo.mimeType, size: 1 },
    };
    const document = withMessageAttachments({
      content: { type: "doc", content: [node] },
      attachments: [memo, FILE],
    });

    expect(document.content).toEqual([
      node,
      { type: "file", attrs: { id: FILE.id, title: FILE.fileName } },
    ]);
  });

  it("selects only fully uploaded attachments", () => {
    expect(MESSAGE_ATTACHMENTS_SELECT.where).toEqual({ status: "Uploaded" });
  });
});

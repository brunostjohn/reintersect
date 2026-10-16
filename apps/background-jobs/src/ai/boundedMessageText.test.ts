import { describe, expect, it } from "vitest";
import { boundedMessageText } from "./boundedMessageText";

const IMAGE = { id: "image-1", fileName: "diagram.png", mimeType: "image/png" };
const FILE = { id: "file-1", fileName: "spec.pdf", mimeType: "application/pdf" };
const VIDEO = { id: "video-1", fileName: "demo.mp4", mimeType: "video/mp4" };

describe("boundedMessageText", () => {
  it("bounds long message bodies without cutting off any attachment markers", () => {
    const result = boundedMessageText({
      content: {
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "body ".repeat(100) }] }],
      },
      attachments: [IMAGE, FILE, VIDEO],
      maxChars: 10,
    });

    expect(result).toEqual({
      text: 'body body\n\n<Image assetId="image-1" title="diagram.png" />\n\n<FileDownload attachmentId="file-1" label="spec.pdf" />\n\n<Video assetId="video-1" />',
      truncated: true,
    });
  });

  it("preserves nested embedded attachments past the limit without duplicating tray uploads", () => {
    const result = boundedMessageText({
      content: {
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "body ".repeat(100) }] },
          {
            type: "blockquote",
            content: [{ type: "image", attrs: { id: IMAGE.id, title: IMAGE.fileName } }],
          },
        ],
      },
      attachments: [IMAGE, FILE],
      maxChars: 10,
    });

    expect(result.text).toContain('<Image assetId="image-1" title="diagram.png" />');
    expect(result.text.match(/<Image /g)).toHaveLength(1);
    expect(result.text).toContain('<FileDownload attachmentId="file-1" label="spec.pdf" />');
    expect(result.truncated).toBe(true);
  });

  it("does not truncate attachment-only messages even when their metadata exceeds the limit", () => {
    const result = boundedMessageText({
      content: { type: "doc", content: [] },
      attachments: [IMAGE],
      maxChars: 5,
    });

    expect(result).toEqual({
      text: '<Image assetId="image-1" title="diagram.png" />',
      truncated: false,
    });
  });

  it("keeps short messages unchanged and truncates plain long messages", () => {
    const content = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "short message" }] }],
    };

    expect(boundedMessageText({ content, maxChars: 20 })).toEqual({
      text: "short message",
      truncated: false,
    });
    expect(boundedMessageText({ content, maxChars: 5 })).toEqual({
      text: "short",
      truncated: true,
    });
  });
});

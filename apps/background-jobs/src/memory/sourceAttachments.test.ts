import type { JSONContent } from "@tiptap/core";
import type {
  MemoryAttachment,
  MemoryAttachmentDerivative,
  MemoryConversationAttachment,
} from "#memory/sourceAttachments";
import { describe, expect, it } from "@effect/vitest";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Array, Effect } from "effect";
import {
  attachmentPending,
  conversationAttachments,
  MEMORY_ATTACHMENT_CAPTION_MAX_CHARS,
  MEMORY_ATTACHMENT_OCR_MAX_CHARS,
  MEMORY_ATTACHMENT_TEXT_MAX_CHARS,
  MEMORY_MESSAGE_ATTACHMENTS_MAX,
  MEMORY_MESSAGE_ATTACHMENTS_MAX_CHARS,
  renderAttachmentBlock,
  withAttachmentBlock,
} from "#memory/sourceAttachments";

const TRUNCATED = " [truncated]";

const derivative = (
  overrides: Partial<MemoryAttachmentDerivative> = {},
): MemoryAttachmentDerivative => ({
  caption: "",
  derivationRevision: 1,
  extractedText: "",
  ocrText: "",
  ...overrides,
});

const image = (overrides: Partial<MemoryAttachment> = {}): MemoryAttachment => ({
  derivative: derivative({
    caption: "A screenshot of the Stripe webhooks page showing a failed delivery.",
    ocrText: "Failed delivery\n500 from the endpoint",
  }),
  fileName: "checkout-500.png",
  fileSize: 2048,
  id: "asset-image-1",
  mimeType: "image/png",
  ...overrides,
});

const file = (overrides: Partial<MemoryAttachment> = {}): MemoryAttachment => ({
  derivative: derivative({
    caption: "The September board pack.",
    extractedText: "Revenue grew twelve percent in August.",
  }),
  fileName: "board-pack-sept.pdf",
  fileSize: 2048,
  id: "asset-file-1",
  mimeType: "application/pdf",
  ...overrides,
});

const conversationAttachment = (
  position: number,
  overrides: Partial<MemoryConversationAttachment["fileUpload"]> = {},
): MemoryConversationAttachment => ({
  position,
  fileUpload: {
    derivative: derivative({ caption: `Caption ${position}` }),
    fileName: `shot-${position}.png`,
    fileSize: 2048,
    id: `asset-${position}`,
    mimeType: "image/png",
    objectUrl: `org/uploads/shot-${position}.png`,
    status: "Uploaded",
    ...overrides,
  },
});

describe("renderAttachmentBlock", () => {
  it("renders the header, the markers and the derived text in order", () => {
    expect(renderAttachmentBlock([image(), file()])).toBe(
      [
        "[attachments shared with this message]",
        '[image "checkout-500.png" asset:asset-image-1]',
        "caption: A screenshot of the Stripe webhooks page showing a failed delivery.",
        "text in image: Failed delivery",
        "500 from the endpoint",
        '[file "board-pack-sept.pdf" (application/pdf, 2.0 KB) asset:asset-file-1]',
        "caption: The September board pack.",
        "document text: Revenue grew twelve percent in August.",
      ].join("\n"),
    );
  });

  it("renders nothing without attachments", () => {
    expect(renderAttachmentBlock([])).toBe("");
  });

  it("omits a line whose field is empty", () => {
    expect(
      renderAttachmentBlock([image({ derivative: derivative({ ocrText: "Only OCR" }) })]),
    ).toBe(
      [
        "[attachments shared with this message]",
        '[image "checkout-500.png" asset:asset-image-1]',
        "text in image: Only OCR",
      ].join("\n"),
    );
  });

  it("keeps document text off images and text in image off files", () => {
    const block = renderAttachmentBlock([
      image({ derivative: derivative({ extractedText: "Never shown" }) }),
      file({ derivative: derivative({ ocrText: "Never shown either" }) }),
    ]);

    expect(block).not.toContain("document text:");
    expect(block).not.toContain("text in image:");
    expect(block).not.toContain("Never shown");
  });

  it("renders the marker alone for a missing or pending derivative", () => {
    const header = "[attachments shared with this message]";
    const marker = '[image "checkout-500.png" asset:asset-image-1]';

    expect(renderAttachmentBlock([image({ derivative: null })])).toBe(`${header}\n${marker}`);
    expect(
      renderAttachmentBlock([
        image({
          derivative: derivative({ caption: "Pending caption", derivationRevision: 0 }),
        }),
      ]),
    ).toBe(`${header}\n${marker}`);
  });

  it("clips the caption, the image text and the document text at their own caps", () => {
    const long = "a".repeat(4000);
    const block = renderAttachmentBlock([
      image({ derivative: derivative({ caption: long, ocrText: long }) }),
      file({ derivative: derivative({ extractedText: long }) }),
    ]);

    expect(block).toContain(
      `caption: ${"a".repeat(MEMORY_ATTACHMENT_CAPTION_MAX_CHARS)}${TRUNCATED}`,
    );
    expect(block).toContain(
      `text in image: ${"a".repeat(MEMORY_ATTACHMENT_OCR_MAX_CHARS)}${TRUNCATED}`,
    );
    expect(block).toContain(
      `document text: ${"a".repeat(MEMORY_ATTACHMENT_TEXT_MAX_CHARS)}${TRUNCATED}`,
    );
  });

  it("keeps a field that fits free of the truncation marker", () => {
    expect(renderAttachmentBlock([image()])).not.toContain(TRUNCATED);
  });

  it("keeps at most six attachments per message", () => {
    const block = renderAttachmentBlock(
      Array.makeBy(MEMORY_MESSAGE_ATTACHMENTS_MAX + 3, (index) =>
        image({ derivative: null, id: `asset-${index}` }),
      ),
    );

    expect(block.split("\n")).toHaveLength(MEMORY_MESSAGE_ATTACHMENTS_MAX + 1);
    expect(block).toContain(`asset:asset-${MEMORY_MESSAGE_ATTACHMENTS_MAX - 1}`);
    expect(block).not.toContain(`asset:asset-${MEMORY_MESSAGE_ATTACHMENTS_MAX}`);
  });

  it("caps the whole block", () => {
    const block = renderAttachmentBlock(
      Array.makeBy(MEMORY_MESSAGE_ATTACHMENTS_MAX, (index) =>
        file({
          derivative: derivative({ extractedText: "b".repeat(MEMORY_ATTACHMENT_TEXT_MAX_CHARS) }),
          id: `asset-${index}`,
        }),
      ),
    );

    expect(block.endsWith(TRUNCATED)).toBe(true);
    expect(block).toHaveLength(MEMORY_MESSAGE_ATTACHMENTS_MAX_CHARS + TRUNCATED.length);
  });
});

describe("withAttachmentBlock", () => {
  it("leaves a body without attachments untouched", () => {
    expect(withAttachmentBlock("We ship on Thursday.", [])).toBe("We ship on Thursday.");
  });

  it("appends the block one blank line under the body", () => {
    expect(withAttachmentBlock("We ship on Thursday.", [image({ derivative: null })])).toBe(
      [
        "We ship on Thursday.",
        "",
        "[attachments shared with this message]",
        '[image "checkout-500.png" asset:asset-image-1]',
      ].join("\n"),
    );
  });

  it("still renders the block for an empty body", () => {
    expect(withAttachmentBlock("   ", [image({ derivative: null })])).toBe(
      [
        "[attachments shared with this message]",
        '[image "checkout-500.png" asset:asset-image-1]',
      ].join("\n"),
    );
  });
});

describe("attachmentPending", () => {
  it("is true for a missing derivative and for revision zero", () => {
    expect(attachmentPending(image({ derivative: null }))).toBe(true);
    expect(attachmentPending(image({ derivative: derivative({ derivationRevision: 0 }) }))).toBe(
      true,
    );
    expect(attachmentPending(image())).toBe(false);
  });
});

describe("conversationAttachments", () => {
  it("orders by position and drops an upload that is not stored", () => {
    const attachments = conversationAttachments([
      conversationAttachment(2),
      conversationAttachment(0),
      conversationAttachment(3, { status: "Pending" }),
      conversationAttachment(1),
    ]);

    expect(attachments.map(({ id }) => id)).toEqual(["asset-0", "asset-1", "asset-2"]);
  });

  it("answers an empty list for a message with no attachments", () => {
    expect(conversationAttachments(undefined)).toEqual([]);
  });
});

describe("asset marker parity", () => {
  const markerContent = (node: JSONContent): JSONContent => ({ type: "doc", content: [node] });

  it.effect("writes the image marker convertToPlainText writes", () =>
    Effect.gen(function* () {
      const attachment = image({ derivative: null });
      const serialized = yield* convertToPlainText(
        "posts",
        markerContent({
          type: "image",
          attrs: { id: attachment.id, title: attachment.fileName },
        }),
        { assetMarkers: true },
      );

      expect(renderAttachmentBlock([attachment]).split("\n")[1]).toBe(serialized);
    }),
  );

  it.effect("writes the file marker convertToPlainText writes", () =>
    Effect.gen(function* () {
      const attachment = file({ derivative: null });
      const serialized = yield* convertToPlainText(
        "posts",
        markerContent({
          type: "file",
          attrs: {
            id: attachment.id,
            size: attachment.fileSize,
            title: attachment.fileName,
            type: attachment.mimeType,
          },
        }),
        { assetMarkers: true },
      );

      expect(renderAttachmentBlock([attachment]).split("\n")[1]).toBe(serialized);
    }),
  );
});

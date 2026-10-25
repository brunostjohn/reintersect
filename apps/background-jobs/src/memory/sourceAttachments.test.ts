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
  MEMORY_ATTACHMENT_SUMMARY_MAX_CHARS,
  MEMORY_ATTACHMENT_TEXT_MAX_CHARS,
  MEMORY_ATTACHMENT_TRANSCRIPT_CUES_MAX,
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
  summaryShort: "",
  summaryText: "",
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
  transcriptCues: [],
  transcriptPending: false,
  videoDurationMs: null,
  voiceMemo: null,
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
  transcriptCues: [],
  transcriptPending: false,
  videoDurationMs: null,
  voiceMemo: null,
  ...overrides,
});

const video = (overrides: Partial<MemoryAttachment> = {}): MemoryAttachment => ({
  derivative: derivative({ caption: "standup", extractedText: "Flattened transcript" }),
  fileName: "standup.mp4",
  fileSize: 2048,
  id: "asset-video-1",
  mimeType: "video/mp4",
  transcriptCues: [
    { startMs: 0, endMs: 4000, text: "Morning everyone." },
    { startMs: 4000, endMs: 9000, text: "The deploy is  blocked\non review." },
    { startMs: 16_000, endMs: 20_000, text: "Ship it Thursday." },
  ],
  transcriptPending: false,
  videoDurationMs: 83_400,
  voiceMemo: null,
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
    videoAsset: null,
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

  it("sends a summarised document's summaries instead of its raw text", () => {
    const block = renderAttachmentBlock([
      file({
        derivative: derivative({
          caption: "",
          extractedText: "Raw page text that the summary replaces.",
          summaryShort: "September board pack: revenue up twelve percent.",
          summaryText: "Board pack for September. Revenue grew twelve percent in August.",
        }),
      }),
    ]);

    expect(block).toBe(
      [
        "[attachments shared with this message]",
        '[file "board-pack-sept.pdf" (application/pdf, 2.0 KB) asset:asset-file-1]',
        "summary: September board pack: revenue up twelve percent.",
        "document summary: Board pack for September. Revenue grew twelve percent in August.",
      ].join("\n"),
    );
  });

  it("caps the document summary at 1200 characters", () => {
    const block = renderAttachmentBlock([
      file({ derivative: derivative({ summaryText: "s".repeat(1500) }) }),
    ]);

    expect(block).toContain(
      `document summary: ${"s".repeat(MEMORY_ATTACHMENT_SUMMARY_MAX_CHARS)}${TRUNCATED}`,
    );
    expect(block).not.toMatch(/^summary:/mu);
    expect(block).not.toContain("document text:");
  });

  it("keeps an image's lines when a summary is somehow present", () => {
    const block = renderAttachmentBlock([
      image({ derivative: derivative({ ocrText: "Only OCR", summaryText: "Never shown" }) }),
    ]);

    expect(block).toContain("text in image: Only OCR");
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

describe("renderAttachmentBlock for videos", () => {
  const header = "[attachments shared with this message]";
  const marker = '[video "standup.mp4" (1:23) asset:asset-video-1]';

  it("renders the transcript as timestamped lines grouped into spans", () => {
    expect(renderAttachmentBlock([video()])).toBe(
      [
        header,
        marker,
        "transcript: [0:00] Morning everyone. The deploy is blocked on review.",
        "[0:16] Ship it Thursday.",
      ].join("\n"),
    );
  });

  it("caps the transcript and says it continues", () => {
    const block = renderAttachmentBlock([
      video({
        transcriptCues: Array.makeBy(400, (index) => ({
          startMs: index * 20_000,
          endMs: index * 20_000 + 5000,
          text: `Cue number ${index} talks through the rollout plan.`,
        })),
      }),
    ]);
    const lines = block.split("\n");
    const transcript = lines.slice(2, -1).join("\n").replace("transcript: ", "");

    expect(lines[2]).toBe("transcript: [0:00] Cue number 0 talks through the rollout plan.");
    expect(lines.at(-1)).toBe("… transcript continues");
    expect(new TextEncoder().encode(transcript).byteLength).toBeLessThanOrEqual(
      MEMORY_ATTACHMENT_TEXT_MAX_CHARS,
    );
    expect(block).not.toContain(TRUNCATED);
  });

  it("says the transcript continues when more cues exist than were loaded", () => {
    const block = renderAttachmentBlock([
      video({
        transcriptCues: Array.makeBy(MEMORY_ATTACHMENT_TRANSCRIPT_CUES_MAX + 1, (index) => ({
          startMs: index * 1000,
          endMs: index * 1000 + 500,
          text: `cue${index}.`,
        })),
      }),
    ]);

    expect(block.split("\n").at(-1)).toBe("… transcript continues");
    expect(block).toContain(`cue${MEMORY_ATTACHMENT_TRANSCRIPT_CUES_MAX - 1}.`);
    expect(block).not.toContain(`cue${MEMORY_ATTACHMENT_TRANSCRIPT_CUES_MAX}.`);
  });

  it("renders the marker alone while the transcript is not ready", () => {
    expect(renderAttachmentBlock([video({ transcriptCues: [] })])).toBe(`${header}\n${marker}`);
  });

  it("omits the duration from the marker while it is unknown", () => {
    expect(renderAttachmentBlock([video({ transcriptCues: [], videoDurationMs: null })])).toBe(
      `${header}\n[video "standup.mp4" asset:asset-video-1]`,
    );
  });

  it("never renders the derivative fields for a video", () => {
    const block = renderAttachmentBlock([video()]);

    expect(block).not.toContain("caption:");
    expect(block).not.toContain("document text:");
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

  it("follows the transcript for a video whatever its derivative says", () => {
    expect(attachmentPending(video({ transcriptCues: [], transcriptPending: true }))).toBe(true);
    expect(attachmentPending(video({ transcriptCues: [] }))).toBe(false);
    expect(attachmentPending(video())).toBe(false);
    expect(attachmentPending(video({ derivative: null }))).toBe(false);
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

  it("carries the cues and duration of a video only once its transcript is ready", () => {
    const cues = [{ startMs: 0, endMs: 4000, text: "Morning everyone." }];
    const videoUpload = (transcriptStatus: "Pending" | "Ready") =>
      conversationAttachment(0, {
        derivative: null,
        fileName: "standup.mp4",
        id: "asset-video-1",
        mimeType: "video/mp4",
        videoAsset: { cues, durationMs: 83_400, status: "Ready", transcriptStatus },
      });

    const ready = conversationAttachments([videoUpload("Ready")]);
    const pending = conversationAttachments([videoUpload("Pending")]);
    const videoFields = ({ transcriptCues, videoDurationMs }: MemoryAttachment) => ({
      transcriptCues,
      videoDurationMs,
    });

    expect(Array.map(ready, videoFields)).toEqual([
      { transcriptCues: cues, videoDurationMs: 83_400 },
    ]);
    expect(Array.map(pending, videoFields)).toEqual([
      { transcriptCues: [], videoDurationMs: 83_400 },
    ]);
    expect(Array.map([...ready, ...pending], attachmentPending)).toEqual([false, true]);
    expect(renderAttachmentBlock(pending)).toBe(
      [
        "[attachments shared with this message]",
        '[video "standup.mp4" (1:23) asset:asset-video-1]',
      ].join("\n"),
    );
  });

  it("waits only on a pending transcript of a video that has not errored", () => {
    const videoUpload = (
      status: "Preparing" | "Ready" | "Errored",
      transcriptStatus: "None" | "Pending" | "Ready" | "Failed",
    ) =>
      conversationAttachment(0, {
        derivative: null,
        mimeType: "video/mp4",
        videoAsset: { cues: [], durationMs: null, status, transcriptStatus },
      });

    const pending = Array.map(
      [
        videoUpload("Preparing", "Pending"),
        videoUpload("Ready", "Pending"),
        videoUpload("Errored", "Pending"),
        videoUpload("Ready", "None"),
        videoUpload("Ready", "Failed"),
        videoUpload("Ready", "Ready"),
        conversationAttachment(0, { derivative: null, mimeType: "video/mp4" }),
      ],
      (attachment) => Array.every(conversationAttachments([attachment]), attachmentPending),
    );

    expect(pending).toEqual([true, true, false, false, false, false, false]);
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

  it.effect("writes the video marker convertToPlainText writes", () =>
    Effect.gen(function* () {
      const attachment = video({ transcriptCues: [] });
      const serialized = yield* convertToPlainText(
        "posts",
        markerContent({
          type: "video",
          attrs: {
            durationMs: attachment.videoDurationMs,
            id: attachment.id,
            title: attachment.fileName,
          },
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

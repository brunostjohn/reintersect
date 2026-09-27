import type { ModelDetails } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService, S3Service } from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import { captureNativeAttachmentsIncluded, nativeAttachmentParts } from "#ai/nativeAttachments";

const PNG_BYTES = new Uint8Array([137, 80, 78, 71]);

const GIBIBYTE = 1024 * 1024 * 1024;

const MODEL: ModelDetails = {
  provider: "AnthropicClaudeCode",
  id: "claude-test",
  displayName: "Claude test",
  inputModalities: ["text", "image"],
};

const USER = { memberId: "member-1", orgId: "org-1", userId: "user-1" };

const candidate = (id: string, mimeType: string, fileSize: number) => ({
  id,
  position: 0,
  fileUpload: {
    id: `file-${id}`,
    bucket: "agent-attachments",
    width: null,
    transformStatus: null,
    transformRevision: 0,
    fileName: `${id}.${mimeType.split("/")[1]}`,
    fileSize,
    mimeType,
    objectUrl: `org-1/conversation-1/message-1/file-${id}`,
  },
});

const makeLayer = () => {
  const reads: Array<string> = [];
  const captures: Array<{ name: string; properties: Record<string, unknown> }> = [];
  const s3 = Layer.succeed(S3Service, {
    agentAttachmentsBucket: "agent-attachments",
    readAgentAttachment: (key: string) =>
      Effect.sync(() => {
        reads.push(key);

        return PNG_BYTES;
      }),
  } as never);
  const prisma = Layer.succeed(PrismaService, {
    videoAsset: {
      findMany: () =>
        Effect.succeed([
          {
            fileUploadId: "file-talk",
            status: "Ready",
            durationMs: 60_000,
            transcriptStatus: "Ready",
            staticRenditionStatus: "Ready",
            fileUpload: { bucket: "agent-attachments" },
            cues: [{ startMs: 0, endMs: 3000, text: "welcome to the demo" }],
          },
        ]),
    },
  } as never);
  const analytics = Layer.succeed(AnalyticsService, {
    sessionFromCtx: () => ({
      capture: (name: string, properties: Record<string, unknown>) =>
        Effect.sync(() => captures.push({ name, properties })),
    }),
  } as never);

  return { layer: Layer.mergeAll(s3, prisma, analytics), reads, captures };
};

describe("nativeAttachmentParts", () => {
  it.effect("keeps videos out of the byte budget and never reads them", () => {
    const harness = makeLayer();
    const candidates = [
      candidate("talk", "video/mp4", GIBIBYTE),
      candidate("shot", "image/png", 1024),
      candidate("raw", "video/quicktime", GIBIBYTE),
    ];

    return Effect.gen(function* () {
      const result = yield* nativeAttachmentParts({
        orgId: "org-1",
        candidates,
        modelDetails: MODEL,
        codingEnabled: false,
      });

      expect(harness.reads).toStrictEqual(["org-1/conversation-1/message-1/file-shot"]);
      expect(result.selected.map(({ id }) => id)).toStrictEqual(["shot", "talk", "raw"]);
      expect(result.video).toStrictEqual({ transcriptCount: 1, pendingCount: 1 });
      expect(result.parts.map(({ type }) => type)).toStrictEqual(["text", "text", "image"]);
      expect(result.parts[0]).toMatchObject({
        type: "text",
        text: expect.stringContaining("[0:00] welcome to the demo"),
      });
      expect(result.parts[1]).toMatchObject({
        type: "text",
        text: expect.stringContaining("This video is still processing"),
      });
    }).pipe(Effect.provide(harness.layer));
  });

  it.effect("captures the video counts with the attachment event", () => {
    const harness = makeLayer();
    const candidates = [
      candidate("talk", "video/mp4", GIBIBYTE),
      candidate("raw", "video/quicktime", GIBIBYTE),
      candidate("shot", "image/png", 1024),
    ];

    return Effect.gen(function* () {
      const { selected, video } = yield* nativeAttachmentParts({
        orgId: "org-1",
        candidates,
        modelDetails: MODEL,
        codingEnabled: true,
      });

      yield* captureNativeAttachmentsIncluded({
        user: USER,
        conversationId: "conversation-1",
        userMessageId: "message-1",
        modelProvider: MODEL.provider,
        modelId: MODEL.id,
        candidates,
        attached: selected,
        selectionAfterCompaction: false,
        video,
      });

      expect(harness.captures).toStrictEqual([
        {
          name: "agent_attachments_included_in_model_input",
          properties: expect.objectContaining({
            native_image_count: 1,
            native_pdf_count: 0,
            native_text_count: 0,
            omitted_count: 0,
            video_transcript_count: 1,
            video_pending_count: 1,
          }),
        },
      ]);
    }).pipe(Effect.provide(harness.layer));
  });
});

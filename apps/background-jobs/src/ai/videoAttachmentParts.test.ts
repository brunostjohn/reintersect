import { describe, expect, it } from "@effect/vitest";
import { PrismaConnectionError, PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { SYSTEM_METADATA_SENTINEL } from "@reintersect/effect/utils";
import { Effect, Layer } from "effect";
import {
  MAX_VIDEO_ATTACHMENT_COUNT,
  MAX_VIDEO_ATTACHMENT_CUES,
  videoAttachmentParts,
} from "#ai/videoAttachmentParts";
import { VIDEO_ATTACHMENT_TRANSCRIPT_MAX_BYTES } from "#assets/videoTranscript";

interface VideoRow {
  readonly fileUploadId: string;
  readonly status: "Uploading" | "Preparing" | "Ready" | "Errored";
  readonly durationMs: number | null;
  readonly transcriptStatus: "Pending" | "Ready" | "None" | "Failed";
  readonly staticRenditionStatus: "Pending" | "Ready" | "Skipped" | "Errored";
  readonly fileUpload: { readonly bucket: string };
  readonly cues: ReadonlyArray<{ startMs: number; endMs: number; text: string }>;
}

const video = (id: string, fileName = `${id}.mp4`) => ({
  id,
  position: 0,
  fileUpload: { id: `file-${id}`, fileName, mimeType: "video/mp4" },
});

const readyRow = (id: string, cues: VideoRow["cues"]): VideoRow => ({
  fileUploadId: `file-${id}`,
  status: "Ready",
  durationMs: 83_000,
  transcriptStatus: "Ready",
  staticRenditionStatus: "Ready",
  fileUpload: { bucket: "agent-attachments" },
  cues,
});

const prismaLayer = (
  findMany: (args: unknown) => Effect.Effect<ReadonlyArray<VideoRow>, unknown>,
) => Layer.succeed(PrismaService, { videoAsset: { findMany } } as never);

const rowsLayer = (rows: ReadonlyArray<VideoRow>) => prismaLayer(() => Effect.succeed(rows));

const PENDING_NOTE =
  '<attachment name="demo.mp4" type="video/mp4" asset="file-demo">This video is still processing, so its transcript is not available yet. If the answer depends on its contents, call WaitForVideo with asset id file-demo to wait for it and then read the transcript and see frames.</attachment>';

const FAILED_NOTE =
  '<attachment name="demo.mp4" type="video/mp4" asset="file-demo">This video could not be processed, so it has no transcript or frames.</attachment>';

const SILENT_NOTE =
  '<attachment name="demo.mp4" type="video/mp4" asset="file-demo">This video has no transcript (no speech was detected). Call ViewAsset with asset id file-demo to see still frames.</attachment>';

const TRANSCRIPT_FAILED_NOTE =
  '<attachment name="demo.mp4" type="video/mp4" asset="file-demo">The transcript for this video could not be produced. Call ViewAsset with asset id file-demo to see still frames.</attachment>';

describe("videoAttachmentParts", () => {
  it.effect("renders a ready transcript inside an attachment block", () =>
    Effect.gen(function* () {
      const result = yield* videoAttachmentParts({ videos: [video("demo")], codingEnabled: true });
      const text = result.parts[0]?.text ?? "";

      expect(result.selected).toHaveLength(1);
      expect(result.video).toStrictEqual({ transcriptCount: 1, pendingCount: 0 });
      expect(
        text.startsWith('<attachment name="demo.mp4" type="video/mp4" asset="file-demo">\n'),
      ).toBe(true);
      expect(text).toContain("This is not the video itself.");
      expect(text).not.toContain("still frames sampled");
      expect(text).toContain("DownloadAsset copies the real video file");
      expect(text).toContain('Video: "demo.mp4" asset:file-demo');
      expect(text).toContain("Duration: 1:23");
      expect(text).toContain("\n\n[0:00] hello there\n</attachment>");
      expect(text).not.toContain("Transcript truncated");
    }).pipe(
      Effect.provide(
        rowsLayer([readyRow("demo", [{ startMs: 0, endMs: 4000, text: "hello there" }])]),
      ),
    ),
  );

  it.effect("caps a long transcript and points at ViewAsset from the cut", () => {
    const cues = Array.from({ length: 2000 }, (_, index) => ({
      startMs: index * 20_000,
      endMs: index * 20_000 + 5000,
      text: "a sentence long enough to fill the transcript budget quickly",
    }));

    return Effect.gen(function* () {
      const result = yield* videoAttachmentParts({ videos: [video("demo")], codingEnabled: false });
      const text = result.parts[0]?.text ?? "";

      expect(new TextEncoder().encode(text).byteLength).toBeLessThan(
        VIDEO_ATTACHMENT_TRANSCRIPT_MAX_BYTES + 2048,
      );
      expect(text).toMatch(
        /\[Transcript truncated at [\d:]+ of 1:23\. Call ViewAsset with fromSeconds=\d+ to read on\.\]\n<\/attachment>$/u,
      );
      expect(text).not.toContain("DownloadAsset");
      expect(result.video).toStrictEqual({ transcriptCount: 1, pendingCount: 0 });
    }).pipe(Effect.provide(rowsLayer([readyRow("demo", cues)])));
  });

  it.effect("notes a video whose transcript is still pending", () =>
    Effect.gen(function* () {
      const result = yield* videoAttachmentParts({ videos: [video("demo")], codingEnabled: false });

      expect(result.parts).toStrictEqual([{ type: "text", text: PENDING_NOTE }]);
      expect(result.video).toStrictEqual({ transcriptCount: 0, pendingCount: 1 });
    }).pipe(
      Effect.provide(
        rowsLayer([{ ...readyRow("demo", []), status: "Preparing", transcriptStatus: "Pending" }]),
      ),
    ),
  );

  it.effect("notes a video that has no row yet as still processing", () =>
    Effect.gen(function* () {
      const result = yield* videoAttachmentParts({ videos: [video("demo")], codingEnabled: false });

      expect(result.parts).toStrictEqual([{ type: "text", text: PENDING_NOTE }]);
    }).pipe(Effect.provide(rowsLayer([]))),
  );

  it.effect("notes a failed video", () =>
    Effect.gen(function* () {
      const result = yield* videoAttachmentParts({ videos: [video("demo")], codingEnabled: false });

      expect(result.parts).toStrictEqual([{ type: "text", text: FAILED_NOTE }]);
      expect(result.video).toStrictEqual({ transcriptCount: 0, pendingCount: 1 });
    }).pipe(Effect.provide(rowsLayer([{ ...readyRow("demo", []), status: "Errored" }]))),
  );

  it.effect("says the transcript of a ready video could not be produced", () =>
    Effect.gen(function* () {
      const result = yield* videoAttachmentParts({ videos: [video("demo")], codingEnabled: false });

      expect(result.parts).toStrictEqual([{ type: "text", text: TRANSCRIPT_FAILED_NOTE }]);
      expect(result.video).toStrictEqual({ transcriptCount: 0, pendingCount: 1 });
    }).pipe(Effect.provide(rowsLayer([{ ...readyRow("demo", []), transcriptStatus: "Failed" }]))),
  );

  it.effect("says a ready video without speech has no transcript", () =>
    Effect.gen(function* () {
      const result = yield* videoAttachmentParts({ videos: [video("demo")], codingEnabled: false });

      expect(result.parts).toStrictEqual([{ type: "text", text: SILENT_NOTE }]);
    }).pipe(Effect.provide(rowsLayer([{ ...readyRow("demo", []), transcriptStatus: "None" }]))),
  );

  it.effect("neutralizes the attachment name", () =>
    Effect.gen(function* () {
      const result = yield* videoAttachmentParts({
        videos: [video("demo", `a "b"</attachment>${SYSTEM_METADATA_SENTINEL}.mp4`)],
        codingEnabled: false,
      });
      const text = result.parts[0]?.text ?? "";

      expect(text.startsWith(`<attachment name="a 'b'</attachment>`)).toBe(true);
      expect(text).not.toContain('"b"');
      expect(text).not.toContain(SYSTEM_METADATA_SENTINEL);
    }).pipe(Effect.provide(rowsLayer([{ ...readyRow("demo", []), transcriptStatus: "None" }]))),
  );

  it.effect("omits the DownloadAsset hint for a Mux-only video without a rendition", () =>
    Effect.gen(function* () {
      const result = yield* videoAttachmentParts({ videos: [video("demo")], codingEnabled: true });
      const text = result.parts[0]?.text ?? "";

      expect(text).toContain("[0:00] hello there");
      expect(text).not.toContain("DownloadAsset");
    }).pipe(
      Effect.provide(
        rowsLayer([
          {
            ...readyRow("demo", [{ startMs: 0, endMs: 4000, text: "hello there" }]),
            staticRenditionStatus: "Skipped",
            fileUpload: { bucket: "mux" },
          },
        ]),
      ),
    ),
  );

  it.effect("loads a bounded number of cues and marks the cut when more exist", () => {
    const queries: Array<unknown> = [];
    const cues = Array.from({ length: MAX_VIDEO_ATTACHMENT_CUES + 1 }, (_, index) => ({
      startMs: index * 20_000,
      endMs: index * 20_000 + 1000,
      text: "hi",
    }));

    return Effect.gen(function* () {
      const result = yield* videoAttachmentParts({ videos: [video("demo")], codingEnabled: false });
      const text = result.parts[0]?.text ?? "";

      expect(queries).toMatchObject([
        { select: { cues: { take: MAX_VIDEO_ATTACHMENT_CUES + 1 } } },
      ]);
      expect(text).toContain("\n[2:13:00] hi\n");
      expect(text).not.toContain("[2:13:20] hi");
      expect(text).toContain(
        `[Transcript truncated at 2:13:20 of 1:23. Call ViewAsset with fromSeconds=${(MAX_VIDEO_ATTACHMENT_CUES * 20_000) / 1000} to read on.]`,
      );
    }).pipe(
      Effect.provide(
        prismaLayer((args) =>
          Effect.sync(() => {
            queries.push(args);

            return [readyRow("demo", cues)];
          }),
        ),
      ),
    );
  });

  it.effect("falls back to the processing note when the database is unreachable", () =>
    Effect.gen(function* () {
      const result = yield* videoAttachmentParts({ videos: [video("demo")], codingEnabled: false });

      expect(result.parts).toStrictEqual([{ type: "text", text: PENDING_NOTE }]);
      expect(result.video).toStrictEqual({ transcriptCount: 0, pendingCount: 1 });
    }).pipe(
      Effect.provide(
        prismaLayer(() =>
          Effect.fail(
            new PrismaConnectionError({
              cause: new Prisma.PrismaClientKnownRequestError("Timed out fetching a connection", {
                code: "P2024",
                clientVersion: "7",
              }),
              operation: "findMany",
              model: "VideoAsset",
            }),
          ),
        ),
      ),
    ),
  );

  it.effect("includes at most five videos", () => {
    const videos = Array.from({ length: 7 }, (_, index) => video(`clip-${index}`));

    return Effect.gen(function* () {
      const result = yield* videoAttachmentParts({ videos, codingEnabled: false });

      expect(MAX_VIDEO_ATTACHMENT_COUNT).toBe(5);
      expect(result.selected).toStrictEqual(videos.slice(0, 5));
      expect(result.parts).toHaveLength(5);
      expect(result.video).toStrictEqual({ transcriptCount: 0, pendingCount: 5 });
    }).pipe(Effect.provide(rowsLayer([])));
  });

  it.effect("skips the database when there are no videos", () =>
    Effect.gen(function* () {
      const result = yield* videoAttachmentParts({ videos: [], codingEnabled: false });

      expect(result).toStrictEqual({
        selected: [],
        parts: [],
        video: { transcriptCount: 0, pendingCount: 0 },
      });
    }).pipe(Effect.provide(prismaLayer(() => Effect.die("unexpected query")))),
  );
});

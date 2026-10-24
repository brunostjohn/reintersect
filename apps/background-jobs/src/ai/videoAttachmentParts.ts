import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, Match, Option, pipe } from "effect";
import { videoDownloadAvailable } from "#assets/videoDownloadSource";
import {
  renderTranscriptLines,
  transcriptTruncationFooter,
  VIDEO_ATTACHMENT_TRANSCRIPT_MAX_BYTES,
  videoDisplayName,
  videoViewHeader,
} from "#assets/videoTranscript";

export const MAX_VIDEO_ATTACHMENT_COUNT = 5;
export const MAX_VIDEO_ATTACHMENT_CUES = 400;

export interface VideoAttachmentCandidate {
  readonly fileUpload: {
    readonly id: string;
    readonly fileName: string;
    readonly mimeType: string;
  };
}

interface VideoAttachmentPartsOptions<A extends VideoAttachmentCandidate> {
  readonly videos: ReadonlyArray<A>;
  readonly codingEnabled: boolean;
}

type VideoAttachmentState = "processing" | "failed" | "silent" | "transcriptFailed";

const attachmentOpening = ({ fileUpload }: VideoAttachmentCandidate) =>
  `<attachment name="${videoDisplayName(fileUpload.fileName)}" type="${fileUpload.mimeType}" asset="${fileUpload.id}">`;

const unavailableNote = (video: VideoAttachmentCandidate, state: VideoAttachmentState) => {
  const { id } = video.fileUpload;
  const note = Match.value(state).pipe(
    Match.when(
      "processing",
      () =>
        `This video is still processing, so its transcript is not available yet. If the answer depends on its contents, call WaitForVideo with asset id ${id} to wait for it and then read the transcript and see frames.`,
    ),
    Match.when(
      "failed",
      () => "This video could not be processed, so it has no transcript or frames.",
    ),
    Match.when(
      "silent",
      () =>
        `This video has no transcript (no speech was detected). Call ViewAsset with asset id ${id} to see still frames.`,
    ),
    Match.when(
      "transcriptFailed",
      () =>
        `The transcript for this video could not be produced. Call ViewAsset with asset id ${id} to see still frames.`,
    ),
    Match.exhaustive,
  );

  return `${attachmentOpening(video)}${note}</attachment>`;
};

export const videoAttachmentParts = Effect.fn("ai.videoAttachmentParts")(function* <
  A extends VideoAttachmentCandidate,
>({ videos, codingEnabled }: VideoAttachmentPartsOptions<A>) {
  const db = yield* PrismaService;

  const selected = Array.take(videos, MAX_VIDEO_ATTACHMENT_COUNT);

  if (selected.length === 0) {
    return { selected, parts: [], video: { transcriptCount: 0, pendingCount: 0 } };
  }

  const rows = yield* db.videoAsset
    .findMany({
      where: { fileUploadId: { in: selected.map(({ fileUpload }) => fileUpload.id) } },
      select: {
        fileUploadId: true,
        status: true,
        durationMs: true,
        transcriptStatus: true,
        staticRenditionStatus: true,
        fileUpload: { select: { bucket: true } },
        cues: {
          orderBy: { seq: "asc" },
          take: MAX_VIDEO_ATTACHMENT_CUES + 1,
          select: { startMs: true, endMs: true, text: true },
        },
      },
    })
    .pipe(
      Effect.catchTags({
        PrismaConnectionError: () => Effect.succeed([]),
      }),
    );
  const byId = HashMap.fromIterable(Array.map(rows, (row) => [row.fileUploadId, row] as const));

  const rendered = Array.map(selected, (video) =>
    Option.match(HashMap.get(byId, video.fileUpload.id), {
      onNone: () => ({ ready: false, text: unavailableNote(video, "processing") }),
      onSome: (row) => {
        if (row.status === "Errored") {
          return { ready: false, text: unavailableNote(video, "failed") };
        }

        const pending = Match.value(row.transcriptStatus).pipe(
          Match.when("Ready", () => Option.none<VideoAttachmentState>()),
          Match.when("Pending", () => Option.some<VideoAttachmentState>("processing")),
          Match.when("None", () => Option.some<VideoAttachmentState>("silent")),
          Match.when("Failed", () => Option.some<VideoAttachmentState>("transcriptFailed")),
          Match.exhaustive,
        );

        if (Option.isSome(pending)) {
          return { ready: false, text: unavailableNote(video, pending.value) };
        }

        const durationMs = Option.fromNullable(row.durationMs);
        const downloadAvailable =
          codingEnabled &&
          videoDownloadAvailable({ bucket: row.fileUpload.bucket, videoAsset: row });
        const header = videoViewHeader({
          fileName: video.fileUpload.fileName,
          assetId: video.fileUpload.id,
          durationMs,
          transcript: "ready",
          framesFollow: false,
          downloadAvailable,
          range: Option.none(),
        });
        const lines = renderTranscriptLines({
          cues: Array.take(row.cues, MAX_VIDEO_ATTACHMENT_CUES),
          fromMs: 0,
          toMs: Number.POSITIVE_INFINITY,
          maxBytes: VIDEO_ATTACHMENT_TRANSCRIPT_MAX_BYTES,
        });
        const truncatedAtMs = Option.orElse(lines.truncatedAtMs, () =>
          pipe(
            Array.get(row.cues, MAX_VIDEO_ATTACHMENT_CUES),
            Option.map((cue) => cue.startMs),
          ),
        );
        const footer = Option.match(truncatedAtMs, {
          onNone: () => "",
          onSome: (atMs) =>
            `\n${transcriptTruncationFooter({ truncatedAtMs: atMs, durationMs, downloadAvailable })}`,
        });

        return {
          ready: true,
          text: `${attachmentOpening(video)}\n${header}\n\n${lines.text}${footer}\n</attachment>`,
        };
      },
    }),
  );
  const transcriptCount = Array.filter(rendered, ({ ready }) => ready).length;

  return {
    selected,
    parts: Array.map(rendered, ({ text }) => ({ type: "text" as const, text })),
    video: { transcriptCount, pendingCount: rendered.length - transcriptCount },
  };
});

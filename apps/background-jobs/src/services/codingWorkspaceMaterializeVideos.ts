import type { MaterializedFile } from "./codingWorkspaceMaterializeSources";
import type { MaterializedEntry } from "./codingWorkspaceMaterializeWrite";
import { S3Service } from "@reintersect/effect/services";
import { MUX_BUCKET } from "@reintersect/effect/videos";
import { Effect, Option } from "effect";
import { ATTACHMENTS_FOLDER, THUMBNAIL_SUFFIX } from "./codingWorkspaceMaterializeNames";

type VideoTranscriptState = "ready" | "processing" | "unavailable";

const VIDEO_NOTE =
  "This video is streamed by Reintersect, so this folder has no raw file for it and path is null.";

const VIDEO_TOOLS_NOTE =
  "ViewAsset with its id reads the transcript and shows still frames; DownloadAsset copies the processed video when a downloadable rendition exists.";

export const isMuxHostedVideo = (file: Pick<MaterializedFile, "bucket">) =>
  file.bucket === MUX_BUCKET;

export const videoThumbnailPath = (name: string) =>
  `${ATTACHMENTS_FOLDER}/${name}${THUMBNAIL_SUFFIX}`;

export const readVideoThumbnail = Effect.fn("codingWorkspaceMaterialize.readVideoThumbnail")(
  function* (file: Pick<MaterializedFile, "id" | "derivative">) {
    const s3 = yield* S3Service;

    const key = Option.fromNullable(file.derivative?.thumbnailKey);
    if (Option.isNone(key)) return Option.none<Uint8Array>();

    return yield* s3.readFile({ bucket: "aphrodite", key: key.value }).pipe(
      Effect.map(Option.some),
      Effect.catchIf(
        (error) => error.cause._tag === "MissingObjectCause",
        () => Effect.succeed(Option.none<Uint8Array>()),
      ),
      Effect.catchTag("S3Error", (cause) =>
        Effect.logWarning("Could not copy a video thumbnail into the sandbox", {
          cause,
          fileId: file.id,
        }).pipe(Effect.as(Option.none<Uint8Array>())),
      ),
    );
  },
);

const transcriptState = (file: Pick<MaterializedFile, "videoAsset">, entry: MaterializedEntry) => {
  if (entry.textPath !== null) return "ready";
  if (file.videoAsset?.status === "Errored") return "unavailable";

  return (file.videoAsset?.transcriptStatus ?? "Pending") === "Pending"
    ? "processing"
    : "unavailable";
};

const transcriptNote = (state: VideoTranscriptState, entry: MaterializedEntry) =>
  ({
    ready: `Its transcript, with [moment m:ss] markers, is at ${entry.textPath}.`,
    processing: `Its transcript is still being prepared and will appear at ${ATTACHMENTS_FOLDER}/${entry.name}.txt on a later turn.`,
    unavailable: "It has no transcript.",
  })[state];

export const videoManifestFields = (
  file: Pick<MaterializedFile, "videoAsset">,
  entry: MaterializedEntry,
) => {
  const transcript = transcriptState(file, entry);

  return {
    path: null,
    kind: "video",
    video: {
      rawFile: false,
      durationMs: file.videoAsset?.durationMs ?? null,
      transcript,
      thumbnailPath: entry.thumbnailPath,
      note: `${VIDEO_NOTE} ${transcriptNote(transcript, entry)} ${VIDEO_TOOLS_NOTE}`,
    },
  };
};

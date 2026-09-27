import type { TranscriptViewStatus } from "#assets/videoAsset";
import { formatVideoTimestamp } from "@reintersect/effect/schema";
import { neutralizeSystemMetadataSentinel } from "@reintersect/effect/utils";
import { Array, Match, Option, pipe } from "effect";
import { utf8Prefix } from "#assets/textCap";

export const VIDEO_TRANSCRIPT_MAX_BYTES = 128 * 1024;
export const VIDEO_ATTACHMENT_TRANSCRIPT_MAX_BYTES = 32 * 1024;
export const TRANSCRIPT_GROUP_SPAN_MS = 15_000;

export const EMPTY_RANGE_NOTE = "[No transcript in this range.]";

const MS_PER_SECOND = 1000;

const encoder = new TextEncoder();

export interface TranscriptCue {
  readonly startMs: number;
  readonly endMs: number;
  readonly text: string;
}

export interface GroupCuesOptions {
  readonly maxSpanMs: number;
}

const cueText = (text: string) => text.replaceAll(/\s+/gu, " ").trim();

export const groupCues = (cues: ReadonlyArray<TranscriptCue>, { maxSpanMs }: GroupCuesOptions) =>
  Array.reduce(cues, Array.empty<TranscriptCue>(), (groups, cue) =>
    Option.match(Array.last(groups), {
      onNone: () => Array.append(groups, { ...cue, text: cueText(cue.text) }),
      onSome: (group) =>
        Math.max(group.endMs, cue.endMs) - group.startMs <= maxSpanMs
          ? Array.append(Array.dropRight(groups, 1), {
              startMs: group.startMs,
              endMs: Math.max(group.endMs, cue.endMs),
              text: `${group.text} ${cueText(cue.text)}`,
            })
          : Array.append(groups, { ...cue, text: cueText(cue.text) }),
    }),
  );

export interface RenderTranscriptLinesOptions {
  readonly cues: ReadonlyArray<TranscriptCue>;
  readonly fromMs: number;
  readonly toMs: number;
  readonly maxBytes: number;
}

export const renderTranscriptLines = ({
  cues,
  fromMs,
  toMs,
  maxBytes,
}: RenderTranscriptLinesOptions) => {
  const groups = groupCues(
    Array.filter(cues, (cue) => cue.startMs < toMs && cue.endMs > fromMs),
    { maxSpanMs: TRANSCRIPT_GROUP_SPAN_MS },
  );
  const lines = Array.map(
    groups,
    (group) =>
      `[${formatVideoTimestamp(group.startMs)}] ${neutralizeSystemMetadataSentinel(group.text)}`,
  );
  const joined = lines.join("\n");
  const encoded = encoder.encode(joined);

  if (encoded.byteLength <= maxBytes) {
    return { text: joined, truncatedAtMs: Option.none<number>() };
  }

  const head = utf8Prefix(encoded, maxBytes);
  const lineEnd = head.lastIndexOf("\n");
  const text = lineEnd > 0 ? head.slice(0, lineEnd) : head;
  const keptLines = text.split("\n").length;

  return {
    text,
    truncatedAtMs: pipe(
      Array.get(groups, keptLines),
      Option.map((group) => group.startMs),
    ),
  };
};

export const videoDisplayName = (fileName: string) =>
  neutralizeSystemMetadataSentinel(fileName).replaceAll(/\s+/gu, " ").replaceAll('"', "'");

const transcriptLabel = (status: TranscriptViewStatus) =>
  Match.value(status).pipe(
    Match.when("ready", () => "ready"),
    Match.when("processing", () => "still processing, call ViewAsset again in a minute"),
    Match.when("unavailable", () => "not available for this video"),
    Match.exhaustive,
  );

const NOT_THE_VIDEO = "This is not the video itself.";

interface HeaderLeadOptions {
  readonly transcript: TranscriptViewStatus;
  readonly framesFollow: boolean;
}

const headerLead = ({ transcript, framesFollow }: HeaderLeadOptions) => {
  if (transcript === "ready" && framesFollow) {
    return `${NOT_THE_VIDEO} It is a machine transcript of the video's audio with [m:ss] timestamps, and still frames sampled from the video follow this result. You cannot see anything between frames or hear anything that is not transcribed.`;
  }
  if (transcript === "ready") {
    return `${NOT_THE_VIDEO} It is a machine transcript of the video's audio with [m:ss] timestamps. You cannot see the video or hear anything that is not transcribed.`;
  }
  if (framesFollow) {
    return `${NOT_THE_VIDEO} No transcript is included; still frames sampled from the video follow this result. You cannot see anything between frames or hear the audio.`;
  }

  return `${NOT_THE_VIDEO} No transcript or frames are included, only the details below.`;
};

export interface VideoHeaderRange {
  readonly fromMs: number;
  readonly toMs: Option.Option<number>;
}

const rangeLabel = ({ fromMs, toMs }: VideoHeaderRange) =>
  Option.match(toMs, {
    onNone: () => `Showing: from ${formatVideoTimestamp(fromMs)}`,
    onSome: (ms) => `Showing: ${formatVideoTimestamp(fromMs)} to ${formatVideoTimestamp(ms)}`,
  });

export interface VideoViewHeaderOptions {
  readonly fileName: string;
  readonly assetId: string;
  readonly durationMs: Option.Option<number>;
  readonly transcript: TranscriptViewStatus;
  readonly framesFollow: boolean;
  readonly downloadAvailable: boolean;
  readonly range: Option.Option<VideoHeaderRange>;
}

export const videoViewHeader = ({
  fileName,
  assetId,
  durationMs,
  transcript,
  framesFollow,
  downloadAvailable,
  range,
}: VideoViewHeaderOptions) => {
  const download = downloadAvailable
    ? " DownloadAsset copies the real video file into the sandbox if you need to inspect it, for example with ffmpeg."
    : "";

  return [
    `${headerLead({ transcript, framesFollow })}${download}`,
    `Video: "${videoDisplayName(fileName)}" asset:${assetId}`,
    `Duration: ${Option.match(durationMs, { onNone: () => "unknown", onSome: formatVideoTimestamp })}`,
    `Transcript: ${transcriptLabel(transcript)}`,
    ...Option.match(range, { onNone: () => [], onSome: (shown) => [rangeLabel(shown)] }),
    `Cite a moment as <AssetRef assetId="${assetId}" time="83" /> (whole seconds from the start, so 1:23 is 83) and embed the video as <Video assetId="${assetId}" />.`,
  ].join("\n");
};

export interface TranscriptTruncationFooterOptions {
  readonly truncatedAtMs: number;
  readonly durationMs: Option.Option<number>;
  readonly downloadAvailable: boolean;
}

export const transcriptTruncationFooter = ({
  truncatedAtMs,
  durationMs,
  downloadAvailable,
}: TranscriptTruncationFooterOptions) => {
  const total = Option.match(durationMs, {
    onNone: () => "",
    onSome: (ms) => ` of ${formatVideoTimestamp(ms)}`,
  });
  const download = downloadAvailable ? ", or use DownloadAsset for the full video" : "";
  const fromSeconds = Math.floor(truncatedAtMs / MS_PER_SECOND);

  return `[Transcript truncated at ${formatVideoTimestamp(truncatedAtMs)}${total}. Call ViewAsset with fromSeconds=${fromSeconds} to read on${download}.]`;
};

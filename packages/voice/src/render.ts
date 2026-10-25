import type {
  RenderVoiceMemoTextOptions,
  StructuringTextOptions,
  VoiceTranscriptLine,
} from "./types.ts";
import { Array, Option, pipe } from "effect";

const WHITESPACE_RUN = /\s+/g;

const SENTENCE_END = /[.!?]$/;

const pad = (value: number) => `${value}`.padStart(2, "0");

export const formatClock = (ms: number) => {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours === 0) return `${minutes}:${pad(seconds)}`;

  return `${hours}:${pad(minutes)}:${pad(seconds)}`;
};

const flatten = (text: string) => text.replace(WHITESPACE_RUN, " ").trim();

const present = (text: string | null) =>
  pipe(
    Option.fromNullable(text),
    Option.map(flatten),
    Option.filter((value) => value.length > 0),
  );

export const renderTranscriptLine = ({
  startMs,
  speakerName,
  external,
  text,
}: VoiceTranscriptLine) =>
  `[${formatClock(startMs)}] ${flatten(speakerName)}${external ? " (external)" : ""}: ${flatten(text)}`;

export const renderVoiceMemoText = ({
  assetId,
  durationMs,
  headline,
  gist,
  status,
  lines,
}: RenderVoiceMemoTextOptions) => {
  const clock = formatClock(durationMs);

  if (status === "pending" || status === "transcribing") {
    return `[voice memo ${clock} asset:${assetId}, transcript pending]`;
  }

  if (status === "failed") return `[voice memo ${clock} asset:${assetId}, no transcript]`;

  const title = pipe(
    present(headline),
    Option.map((text) => ` "${text}"`),
    Option.getOrElse(() => ""),
  );

  return Array.join(
    [
      `[voice memo ${clock}${title} asset:${assetId}]`,
      ...Option.toArray(Option.map(present(gist), (text) => `Summary: ${text}`)),
      ...Array.map(lines, renderTranscriptLine),
    ],
    "\n",
  );
};

export const structuringText = ({ headline, gist, lines }: StructuringTextOptions) => {
  const lead = Array.getSomes([
    Option.map(present(headline), (text) => (SENTENCE_END.test(text) ? text : `${text}.`)),
    present(gist),
  ]);

  const opening = Array.match(lead, {
    onEmpty: () => [],
    onNonEmpty: (parts) => [Array.join(parts, " ")],
  });

  return Array.join([...opening, ...Array.map(lines, renderTranscriptLine)], "\n");
};

import type { TranscriptState, VideoCue } from "./types";
import { Array, Option } from "effect";

export type VideoTranscriptItem =
  | { readonly kind: "header"; readonly key: string }
  | {
      readonly kind: "state";
      readonly key: string;
      readonly state: Exclude<TranscriptState, "ready">;
    }
  | { readonly kind: "cue"; readonly key: string; readonly cue: VideoCue };

export interface VideoTranscriptItemsOptions {
  readonly state: TranscriptState;
  readonly cues: ReadonlyArray<VideoCue>;
  readonly open: boolean;
}

const cueItems = ({
  state,
  cues,
}: VideoTranscriptItemsOptions): ReadonlyArray<VideoTranscriptItem> =>
  state === "ready"
    ? Array.map(cues, (cue) => ({ kind: "cue" as const, key: `cue:${cue.seq}`, cue }))
    : [{ kind: "state", key: "state", state }];

export const videoTranscriptItems = (
  options: VideoTranscriptItemsOptions,
): ReadonlyArray<VideoTranscriptItem> => [
  { kind: "header", key: "header" },
  ...(options.open ? cueItems(options) : []),
];

export const activeCueSeq = (cues: ReadonlyArray<VideoCue>, currentTimeMs: number) =>
  Option.getOrNull(
    Option.map(
      Array.findLast(cues, (cue) => cue.startMs <= currentTimeMs),
      (cue) => cue.seq,
    ),
  );

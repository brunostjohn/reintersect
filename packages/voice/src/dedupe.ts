import type { EchoOptions } from "./types.ts";
import { Array, pipe } from "effect";
import { DEDUPE_TOLERANCE_MS, ECHO_MIN_OVERLAP } from "#constants";

const PUNCTUATION = /[^\p{L}\p{N}\s]/gu;

const WHITESPACE_RUN = /\s+/;

const wordSet = (text: string) =>
  pipe(
    text.toLowerCase().replace(PUNCTUATION, "").split(WHITESPACE_RUN),
    Array.filter((word) => word.length > 0),
    Array.dedupe,
  );

const containment = (room: ReadonlyArray<string>, personal: ReadonlyArray<string>) =>
  room.length === 0 ? 0 : Array.intersection(room, personal).length / room.length;

export const isEchoOfPersonalTrack = ({
  startMs,
  endMs,
  text,
  personalWords,
  toleranceMs = DEDUPE_TOLERANCE_MS,
}: EchoOptions) => {
  const overlapping = Array.filter(
    personalWords,
    (word) => word.startMs <= endMs + toleranceMs && word.endMs >= startMs - toleranceMs,
  );

  if (overlapping.length === 0) return false;

  const personalText = Array.join(
    Array.map(overlapping, (word) => word.text),
    " ",
  );

  return containment(wordSet(text), wordSet(personalText)) >= ECHO_MIN_OVERLAP;
};

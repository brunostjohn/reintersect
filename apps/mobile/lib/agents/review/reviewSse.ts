import { CodingReviewEvent } from "@reintersect/effect/codingReview";
import { Array, Schema } from "effect";

const decodeEvent = Schema.decodeUnknownOption(Schema.parseJson(CodingReviewEvent));

const frameData = (frame: string) => {
  const lines = frame
    .split("\n")
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice("data:".length).replace(/^ /u, ""));

  return lines.length === 0 ? [] : [lines.join("\n")];
};

export const splitSseFrames = (buffer: string) => {
  const frames = buffer.replace(/\r\n/gu, "\n").split("\n\n");
  const rest = frames.pop() ?? "";

  return { data: frames.flatMap(frameData), rest };
};

export const reviewEvents = (data: ReadonlyArray<string>) =>
  Array.filterMap(data, (frame) => decodeEvent(frame));

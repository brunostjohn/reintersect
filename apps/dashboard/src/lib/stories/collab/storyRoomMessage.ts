import { StoryRoomMessageJsonSchema } from "@reintersect/backend/client";
import { Option, Schema } from "effect";

export const storyRoomReason = (payload: string) =>
  Option.map(
    Schema.decodeUnknownOption(StoryRoomMessageJsonSchema)(payload),
    ({ reason }) => reason,
  );

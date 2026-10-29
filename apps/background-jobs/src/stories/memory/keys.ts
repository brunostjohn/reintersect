import type { RecordStoryMemoryInput } from "./types.ts";
import { memoryContentHash } from "@reintersect/agent-memory";
import { Option } from "effect";

const STORY_FACT_KEY_LENGTH = 16;

export const storyFactKey = ({ text }: RecordStoryMemoryInput) =>
  Option.map(Option.fromNullable(text), (fact) =>
    memoryContentHash(fact).slice(0, STORY_FACT_KEY_LENGTH),
  );

export const storyMemoryJobKey = (request: RecordStoryMemoryInput) =>
  Option.match(storyFactKey(request), {
    onNone: () => request.steerId,
    onSome: (factKey) => `${request.steerId}:${factKey}`,
  });

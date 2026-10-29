import { Array } from "effect";

export const STORY_PARTICIPANTS_LIMIT = 8;

export const storyParticipantIds = (memberIds: ReadonlyArray<string> | null | undefined) =>
  Array.take(Array.dedupe(memberIds ?? []), STORY_PARTICIPANTS_LIMIT);

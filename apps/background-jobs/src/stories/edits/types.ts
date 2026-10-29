import type { Prisma } from "@reintersect/database";
import type { StoryAudience, StoryGate } from "@reintersect/effect/schema";
import type { StoryHumanEditSession } from "@reintersect/story-doc";
import type { Option } from "effect";
import type { RecordStoryMemoryPayload } from "#stories/memory/contract";
import type { NarrowStoryBlocksPayload, RecordStoryEditPayload } from "./contract.ts";
import type { EDITED_STORY_SELECT } from "./story.ts";

export type RecordStoryEditInput = typeof RecordStoryEditPayload.Type;

export type NarrowStoryBlocksInput = typeof NarrowStoryBlocksPayload.Type;

export interface NarrowBlockRowsOptions {
  readonly organizationId: string;
  readonly storyId: string;
  readonly blockIds: ReadonlyArray<string>;
  readonly gate: StoryGate;
}

export interface NarrowMemoryFactsOptions {
  readonly organizationId: string;
  readonly gate: StoryGate;
  readonly steerIds: ReadonlyArray<string>;
}

export type StoryEditBlocks = Pick<StoryHumanEditSession, "before" | "after">;

export type EditedStoryRow = Prisma.StoryGetPayload<{ select: typeof EDITED_STORY_SELECT }>;

export interface EditedStory {
  readonly row: EditedStoryRow;
  readonly audience: StoryAudience;
}

export interface EditTexts {
  readonly before: Option.Option<string>;
  readonly after: Option.Option<string>;
}

export interface StoryEditContext {
  readonly session: StoryHumanEditSession;
  readonly story: EditedStory;
  readonly key: string;
}

export interface StoryReadersAmongOptions {
  readonly story: EditedStory;
  readonly gate: StoryGate | null;
  readonly memberIds: ReadonlyArray<string>;
}

export interface StorySteersRecorded {
  readonly storyId: string;
  readonly gate: StoryGate | null;
}

export type StoryMemoryRequest = typeof RecordStoryMemoryPayload.Type;

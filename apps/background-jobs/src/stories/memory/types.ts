import type { MemoryScope } from "@reintersect/agent-memory";
import type { Prisma } from "@reintersect/database";
import type { StoryAudience, StoryGate } from "@reintersect/effect/schema";
import type { RecordStoryMemoryPayload } from "./contract.ts";
import type { STORY_MEMORY_STEER_SELECT } from "./steer.ts";
import { Data, type Option } from "effect";

export type RecordStoryMemoryInput = typeof RecordStoryMemoryPayload.Type;

export type StoryMemorySteer = Prisma.StorySteerGetPayload<{
  select: typeof STORY_MEMORY_STEER_SELECT;
}>;

export type StoryMemoryPlacementSkip =
  | "circleUnavailable"
  | "agentChatGone"
  | "sharedAgentChat"
  | "unreadableScope";

export type StoryMemoryPlacement = Data.TaggedEnum<{
  Placed: { readonly scope: MemoryScope; readonly readers: StoryAudience };
  Skipped: { readonly reason: StoryMemoryPlacementSkip };
}>;

export const StoryMemoryPlacement = Data.taggedEnum<StoryMemoryPlacement>();

export interface StoryMemoryPlacementOptions {
  readonly organizationId: string;
  readonly audience: StoryAudience;
  readonly steerGate: Option.Option<StoryGate>;
}

export interface SteerFactTextOptions {
  readonly steer: StoryMemorySteer;
  readonly title: string;
  readonly given: Option.Option<string>;
}

export interface StoryMemoryOperationOptions {
  readonly steer: StoryMemorySteer;
  readonly scope: MemoryScope;
  readonly text: string;
  readonly factKey: Option.Option<string>;
  readonly supersedes: Option.Option<string>;
}

export interface StorySteerStamp {
  readonly id: string;
  readonly createdAt: Date;
}

export interface BlockEditMemory {
  readonly id: string;
  readonly scopeKey: string;
  readonly steer: StorySteerStamp;
}

export interface BlockEditHistory {
  readonly older: ReadonlyArray<BlockEditMemory>;
  readonly blockedByNewer: boolean;
}

export interface BlockEditMemoriesOptions {
  readonly organizationId: string;
  readonly steer: StoryMemorySteer;
}

export interface WriteStoryMemoryOptions {
  readonly organizationId: string;
  readonly steer: StoryMemorySteer;
  readonly scope: MemoryScope;
  readonly text: string;
  readonly factKey: Option.Option<string>;
  readonly gate: Option.Option<StoryGate>;
  readonly older: ReadonlyArray<BlockEditMemory>;
}

export interface RetireBlockMemoriesOptions {
  readonly organizationId: string;
  readonly storyId: string;
  readonly memoryIds: ReadonlyArray<string>;
}

export interface StoryEditMemoriesOptions {
  readonly organizationId: string;
  readonly steerIds: ReadonlyArray<string>;
  readonly citingStoryIds: ReadonlyArray<string>;
}

export interface RetractStoryMemoriesOptions {
  readonly organizationId: string;
  readonly memoryIds: ReadonlyArray<string>;
}

export interface ExistingStoryMemoryOptions {
  readonly organizationId: string;
  readonly storyId: string;
  readonly sourceKey: string;
}

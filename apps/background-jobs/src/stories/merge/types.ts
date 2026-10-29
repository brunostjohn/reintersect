import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryRejectReason } from "@reintersect/story-doc";
import { type Array, Data, type Option } from "effect";

export type MergeBlockReason = "alreadyMerged" | "missing";

export interface MergeStanding {
  readonly mergedIntoStoryId: string | null;
}

export type MergeChain = Array.NonEmptyReadonlyArray<string>;

export interface CommitMergeOptions {
  readonly organizationId: string;
  readonly storyId: string;
  readonly chain: MergeChain;
  readonly gate: StoryGate | null;
}

export type MergeCommit = Data.TaggedEnum<{
  Committed: { readonly sources: number; readonly steers: number };
  Blocked: { readonly reason: MergeBlockReason };
}>;

export const MergeCommit = Data.taggedEnum<MergeCommit>();

export interface MergeStoriesOptions {
  readonly organizationId: string;
  readonly storyId: string;
  readonly intoStoryId: string;
  readonly requestedByMemberId: string;
}

export interface PersonMergeWriteIdOptions {
  readonly storyId: string;
  readonly intoStoryId: string;
  readonly requestId: Option.Option<string>;
}

export interface ResolveMergeChainOptions {
  readonly organizationId: string;
  readonly storyId: string;
  readonly intoStoryId: string;
}

export type StoryMergeRevertReason = StoryRejectReason | "narrowerTarget" | "missing" | "failed";

export interface RevertPersonMergeOptions extends ResolveMergeChainOptions {
  readonly reason: StoryMergeRevertReason;
}

export type StoryMergeSkipReason = MergeBlockReason | "sameStory" | "narrowerTarget" | "noResult";

export type StoryMergeOutcome = Data.TaggedEnum<{
  Merged: { readonly sources: number; readonly steers: number };
  Rejected: { readonly reason: StoryRejectReason };
  Skipped: { readonly reason: StoryMergeSkipReason };
}>;

export const StoryMergeOutcome = Data.taggedEnum<StoryMergeOutcome>();

import type { TeamConnectionPeer } from "@reintersect/database/generatedClient";
import type { StoryOpResult } from "@reintersect/story-doc";
import type { PurgeStoryEvidencePayload } from "#stories/jobs/contract";
import type { StoryEvidenceRef } from "#stories/jobs/types";
import { type Array, Data, type Option } from "effect";

export type StoryEvidenceRefKind = StoryEvidenceRef["kind"];

export type PurgeStoryEvidenceInput = typeof PurgeStoryEvidencePayload.Type;

export interface PurgeWriteIdOptions {
  readonly storyId: string;
  readonly refs: ReadonlyArray<StoryEvidenceRef>;
  readonly restartKey: string | undefined;
}

export interface CitingStory {
  readonly storyId: string;
  readonly refs: Array.NonEmptyReadonlyArray<StoryEvidenceRef>;
}

export interface CitingStoriesOptions {
  readonly organizationId: string;
  readonly refs: ReadonlyArray<StoryEvidenceRef>;
}

export interface PurgeStoryDocOptions {
  readonly storyId: string;
  readonly refs: Array.NonEmptyReadonlyArray<StoryEvidenceRef>;
  readonly writeId: string;
}

export interface ScrubStoryRowsOptions {
  readonly organizationId: string;
  readonly refs: ReadonlyArray<StoryEvidenceRef>;
}

export interface ScrubCitingRowsOptions extends ScrubStoryRowsOptions {
  readonly citingStoryIds: ReadonlyArray<string>;
}

export type AppliedStoryOp = Extract<StoryOpResult, { readonly _tag: "applied" }>;

export interface DroppedMachineTextOptions {
  readonly result: AppliedStoryOp;
  readonly machineBlockIds: ReadonlyArray<string>;
}

export interface PairsOptions {
  readonly organizationId: string;
  readonly pairs: string;
}

export interface UnsourcedBriefOptions extends PairsOptions {
  readonly storyIds: ReadonlyArray<string>;
}

export interface ScrubPassageAnchorsOptions {
  readonly storyId: string;
  readonly result: AppliedStoryOp;
}

export type PassageAnchorFate = "kept" | "contextLost" | "gone";

export interface AnchoredRow {
  readonly id: string;
  readonly anchor: unknown;
}

export interface PassageAnchorScrub {
  readonly reactionsDropped: number;
  readonly reactionsNarrowed: number;
  readonly runsCleared: number;
  readonly runsNarrowed: number;
}

export type StoryDocPurge = Data.TaggedEnum<{
  Purged: {
    readonly storyId: string;
    readonly changedBlocks: number;
    readonly droppedMachineText: boolean;
    readonly result: AppliedStoryOp;
  };
  Missing: { readonly storyId: string };
  Rejected: { readonly storyId: string };
}>;

export const StoryDocPurge = Data.taggedEnum<StoryDocPurge>();

export interface CitedBlock {
  readonly storyId: string;
  readonly blockId: string;
}

export interface CitationKey {
  readonly storyId: string;
  readonly blockId: string;
  readonly refKind: string;
  readonly refId: string;
}

export interface CitationRow extends CitationKey {
  readonly organizationId: string;
}

export interface OrphanSweepState {
  readonly after: Option.Option<CitationKey>;
  readonly pages: number;
  readonly orphans: number;
  readonly done: boolean;
}

export type ConnectPeerOrganization = Pick<TeamConnectionPeer, "organizationId" | "teamId">;

export interface RetractedEvidenceOptions {
  readonly targetPeer: ConnectPeerOrganization;
  readonly conversationIds: ReadonlyArray<string>;
  readonly messageIds: ReadonlyArray<string>;
}

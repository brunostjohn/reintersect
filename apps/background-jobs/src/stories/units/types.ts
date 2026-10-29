import type { StoryGate, StorySourceKind } from "@reintersect/effect/schema";
import { STORY_UNGATED_KEY } from "@reintersect/effect/schema";
import { Data, Option, Schema } from "effect";

export {
  agentChatSourceKey as agentChatUnitKey,
  callSourceKey as callUnitKey,
  codingSessionSourceKey as codingSessionUnitKey,
  conversationSourceKey as conversationUnitKey,
  type DmWindowSourceKeyOptions as DmWindowUnitKeyOptions,
  dmPairSourceKeyPrefix as dmPairUnitKeyPrefix,
  dmWindowSourceKey as dmWindowUnitKey,
} from "@reintersect/effect/schema";

export const STORY_UNIT_KINDS = [
  "conversation",
  "call",
  "dmWindow",
  "agentChat",
  "codingSession",
] as const satisfies ReadonlyArray<StorySourceKind>;

export type StoryUnitKind = (typeof STORY_UNIT_KINDS)[number];

export const STORY_UNIT_INELIGIBLE_REASONS = [
  "mergedConversation",
  "noSummary",
  "fewMessages",
  "oneSided",
  "fewWords",
  "deletedChat",
  "unanswered",
  "noPrompt",
] as const;

export type StoryUnitIneligibleReason = (typeof STORY_UNIT_INELIGIBLE_REASONS)[number];

export type StoryUnitEligibility = Data.TaggedEnum<{
  Eligible: Record<never, never>;
  Ineligible: { readonly reason: StoryUnitIneligibleReason };
}>;

export const StoryUnitEligibility = Data.taggedEnum<StoryUnitEligibility>();

export const STORY_UNIT_WORKSPACE_ROOM = "workspace";

export interface StoryUnitDraft {
  readonly organizationId: string;
  readonly kind: StoryUnitKind;
  readonly sourceKey: string;
  readonly sourceId: string;
  readonly gateKey: string;
  readonly roomKey: string;
  readonly eligibility: StoryUnitEligibility;
  readonly textHash: string;
  readonly startedAt: Date;
  readonly lastActivityAt: Date;
  readonly participantIds: ReadonlyArray<string>;
  readonly entityKeys: ReadonlyArray<string>;
  readonly resourceKeys: ReadonlyArray<string>;
}

export interface LoadedStoryUnit {
  readonly draft: StoryUnitDraft;
  readonly text: string;
}

export const StoryUnitFeedCursorSchema = Schema.Struct({
  at: Schema.Number,
  id: Schema.String,
});

export type StoryUnitFeedCursor = typeof StoryUnitFeedCursorSchema.Type;

export interface StoryUnitPageOptions {
  readonly organizationId: string;
  readonly after: Option.Option<StoryUnitFeedCursor>;
  readonly limit: number;
}

export interface StoryUnitPage {
  readonly units: ReadonlyArray<LoadedStoryUnit>;
  readonly cursor: Option.Option<StoryUnitFeedCursor>;
  readonly done: boolean;
}

export interface StoryUnitSourceOptions {
  readonly organizationId: string;
  readonly ids: ReadonlyArray<string>;
}

export interface DmPairMembers {
  readonly memberAId: string;
  readonly memberBId: string;
}

export const storyUnitGateColumns = (gate: Option.Option<StoryGate>) => ({
  gateKey: Option.getOrElse(gate, (): string => STORY_UNGATED_KEY),
  roomKey: Option.getOrElse(gate, (): string => STORY_UNIT_WORKSPACE_ROOM),
});

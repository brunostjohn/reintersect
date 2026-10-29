import type { StoryCorrectionKind, StoryGate, StorySteerKind } from "@reintersect/effect/schema";
import type { StoryPassageAnchor } from "@reintersect/tiptap/isomorphic/story/attrs";
import type { SessionCtx } from "@reintersect/zero/helpers";

export type StoryWriteUrgency = "urgent" | "normal";

export interface MarkStoryDirtyRequest {
  readonly storyId: string;
  readonly urgency: StoryWriteUrgency;
}

export interface RequestStoryWriteRequest {
  readonly storyId: string;
  readonly reason: "manual";
}

export type StoryAgentRunAction = "run" | "undo";

export interface RequestAgentRunRequest {
  readonly runId: string;
  readonly action: StoryAgentRunAction;
}

export interface RequestMergeRequest {
  readonly organizationId: string;
  readonly storyId: string;
  readonly intoStoryId: string;
  readonly requestedByMemberId: string;
}

export type StoryEvidenceRefKind =
  | "chatMessage"
  | "dmMessage"
  | "conversation"
  | "agentChat"
  | "agentMessage"
  | "call"
  | "decision";

export interface StoryEvidenceRef {
  readonly kind: StoryEvidenceRefKind;
  readonly id: string;
}

export interface RequestEvidencePurgeRequest {
  readonly organizationId: string;
  readonly refs: ReadonlyArray<StoryEvidenceRef>;
}

export type StoryRegateScope =
  | { readonly _tag: "circle"; readonly teamId: string }
  | { readonly _tag: "agentChat"; readonly agentConversationId: string }
  | { readonly _tag: "story"; readonly storyId: string };

export interface RequestRegateRequest {
  readonly organizationId: string;
  readonly scope: StoryRegateScope;
}

export interface RequestStoryBriefRequest {
  readonly organizationId: string;
}

export interface CircleEvidenceLookup {
  readonly organizationId: string;
  readonly teamId: string;
}

export interface RegeneratedTurnLookup {
  readonly conversationId: string;
  readonly assistantMessageId: string;
}

export interface EditedTurnLookup {
  readonly conversationId: string;
  readonly userMessageId: string;
}

export interface StoryBlockLookup {
  readonly storyId: string;
  readonly blockId: string;
}

export interface StoryPassageLookup {
  readonly storyId: string;
  readonly anchor: StoryPassageAnchor;
}

export interface ResolvedStoryPassage {
  readonly anchor: StoryPassageAnchor;
  readonly gate: StoryGate | null;
}

export interface ClaimedBlockGate extends StoryBlockLookup {
  readonly ctx: SessionCtx;
  readonly gate: StoryGate | null;
}

export interface ClaimedPassageGate extends StoryPassageLookup {
  readonly ctx: SessionCtx;
  readonly gate: StoryGate | null;
}

export interface StorySteerLabel {
  readonly kind: StorySteerKind;
  readonly gateKey?: string;
  readonly blockId?: string;
  readonly anchor?: StoryPassageAnchor;
  readonly instruction?: string;
  readonly beforeText?: string;
  readonly afterText?: string;
  readonly runId?: string;
  readonly relatedStoryId?: string;
  readonly sourceRef?: string;
  readonly outcome?: string;
  readonly guidanceIds?: ReadonlyArray<string>;
}

export type StoryCorrectionPayload = Readonly<Record<string, string | boolean | null>>;

export interface StoryCorrectionLabel {
  readonly kind: StoryCorrectionKind;
  readonly payload: StoryCorrectionPayload;
}

export interface StoryLabels {
  readonly ctx: SessionCtx;
  readonly storyId: string;
  readonly steer: StorySteerLabel;
  readonly correction?: StoryCorrectionLabel;
}

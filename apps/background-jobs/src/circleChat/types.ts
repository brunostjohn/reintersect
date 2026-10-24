import type { ChatMessage, MessageSource } from "@reintersect/chat-structuring/contract";
import type { ScoredTarget } from "@reintersect/chat-structuring/scorer";
import type { PassResult } from "@reintersect/chat-structuring/simulate";
import type { CircleAgentLevel } from "@reintersect/effect/schema";
import type { MessageFiling, TeamKind } from "@reintersect/effect/schema/circleChat";
import type { Duration, HashSet, Option } from "effect";
import type { AssignModelOutput, PromiseAct } from "#circleChat/prompts/assign";
import type { ServiceTier, StructuringProvider } from "#circleChat/route/types";

export type PlacementPass = "place" | "recheck";

export type StructuringPass = PlacementPass | "batch";

export type LoggedPass = StructuringPass | "mention";

export type PlacementPipeline = "frontier" | "cascade";

export type ShadowPipelineSetting = PlacementPipeline | "none";

export type StructuringVisibility = "shadow" | "visible";

export interface AuthorMember {
  readonly memberId: string;
  readonly userId: string;
}

export interface StructuringMessage {
  readonly message: ChatMessage;
  readonly filing: MessageFiling;
  readonly postId: string | null;
  readonly authorName: string;
  readonly member: Option.Option<AuthorMember>;
}

export type CircleVisibility = "public" | "private";

export interface CircleScope {
  readonly teamId: string;
  readonly organizationId: string;
  readonly kind: TeamKind;
  readonly visibility: CircleVisibility;
  readonly external: boolean;
  readonly connected: boolean;
  readonly level: CircleAgentLevel;
}

export interface StructuringSettings {
  readonly primary: PlacementPipeline;
  readonly shadow: ShadowPipelineSetting;
  readonly visibility: StructuringVisibility;
  readonly sources: HashSet.HashSet<MessageSource>;
}

export interface NewConversationHint {
  readonly key: string;
  readonly titleHint: string;
}

export interface PipelineCall {
  readonly provider: StructuringProvider;
  readonly model: Option.Option<string>;
  readonly promptVersion: Option.Option<string>;
  readonly costUsd: Option.Option<number>;
  readonly latencyMs: number;
  readonly fallbackReason: Option.Option<string>;
}

export interface PromiseActAnswer {
  readonly messageId: string;
  readonly act: PromiseAct;
  readonly confidence: number;
}

export interface RawAnswer {
  readonly conversation: string;
  readonly confidence: number;
}

export type AssignCallOutcome = "answered" | "malformed" | "failed";

export interface AssignCallRecord {
  readonly call: "initial" | "repair";
  readonly provider: StructuringProvider;
  readonly model: string;
  readonly outcome: AssignCallOutcome;
  readonly answer: AssignModelOutput | null;
  readonly errors: ReadonlyArray<string>;
  readonly costUsd: number | null;
  readonly serviceTier?: ServiceTier;
}

export interface PipelineTrace {
  readonly answers: ReadonlyMap<string, RawAnswer>;
  readonly calls: ReadonlyArray<AssignCallRecord>;
  readonly scored: ReadonlyMap<string, ScoredTarget>;
  readonly promiseActs?: ReadonlyArray<PromiseActAnswer>;
}

export interface PipelineRun {
  readonly pipeline: PlacementPipeline;
  readonly call: PipelineCall;
  readonly result: PassResult;
  readonly newConversations: ReadonlyArray<NewConversationHint>;
  readonly failedIds: ReadonlyArray<string>;
  readonly trace: PipelineTrace;
}

export type ShadowRun =
  | { readonly _tag: "Ran"; readonly run: PipelineRun }
  | { readonly _tag: "Unavailable"; readonly pipeline: PlacementPipeline }
  | { readonly _tag: "Failed"; readonly pipeline: PlacementPipeline };

export interface RecheckFollowUp {
  readonly messageIds: ReadonlyArray<string>;
  readonly delay: Duration.Duration;
}

export interface BurstFollowUp {
  readonly postId: string;
  readonly messageIds: ReadonlyArray<string>;
}

export interface FiledFollowUp {
  readonly messageId: string;
  readonly fromPostId: string | null;
  readonly toPostId: string | null;
}

export interface PlacementFollowUps {
  readonly recheck: Option.Option<RecheckFollowUp>;
  readonly cardRefresh: ReadonlyArray<string>;
  readonly memoryExtraction: ReadonlyArray<string>;
  readonly searchSync: ReadonlyArray<string>;
  readonly burstNotifications: ReadonlyArray<BurstFollowUp>;
  readonly filed: ReadonlyArray<FiledFollowUp>;
  readonly continuePlacement: boolean;
  readonly promises: boolean;
}

export type CircleSkipReason =
  | "flag_off"
  | "posts_only"
  | "connected"
  | "follower"
  | "missing_circle";

export type CircleWork = "shared" | "local";

export interface OpenCircleOptions {
  readonly work?: CircleWork;
}

export type PlacementSkipReason = CircleSkipReason | "no_targets";

export type PlacementPassResult =
  | { readonly _tag: "Busy" }
  | {
      readonly _tag: "Skipped";
      readonly reason: PlacementSkipReason;
      readonly followUps: PlacementFollowUps;
    }
  | {
      readonly _tag: "Placed";
      readonly appliedIds: ReadonlyArray<string>;
      readonly createdConversationIds: ReadonlyArray<string>;
      readonly followUps: PlacementFollowUps;
    };

export interface RunPlacementPassOptions {
  readonly teamId: string;
  readonly requestKey: string;
  readonly pass: PlacementPass;
  readonly targetIds?: ReadonlyArray<string>;
}

export interface RunBatchPassOptions {
  readonly teamId: string;
  readonly requestKey: string;
}

export type BatchPassResult =
  | { readonly _tag: "Skipped"; readonly reason: PlacementSkipReason; readonly remaining: boolean }
  | {
      readonly _tag: "Logged";
      readonly messageIds: ReadonlyArray<string>;
      readonly remaining: boolean;
    };

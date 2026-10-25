import type {
  CallSummary,
  CallSummaryIssue,
  CallSummaryLiveItemKind,
  CallSummaryWireGeneration,
} from "@reintersect/calls";
import type { Effect, Schema } from "effect";

export type CallSummaryStage = "single" | "chunk" | "reduce" | "repair";

export interface CallSummaryGenerationRequest<A, I> {
  readonly stage: CallSummaryStage;
  readonly prompt: string;
  readonly schema: Schema.Schema<A, I>;
}

export interface CallSummaryGeneration<A> {
  readonly value: A;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly costUsd: number | null;
}

export type CallSummaryGenerate<E, R> = <A, I extends Record<string, unknown>>(
  request: CallSummaryGenerationRequest<A, I>,
) => Effect.Effect<CallSummaryGeneration<A>, E, R>;

export interface CallSummaryUsage {
  readonly calls: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly costUsd: number;
}

interface CallSummaryOutcomeBase {
  readonly chunked: boolean;
  readonly repaired: boolean;
  readonly initialIssues: readonly CallSummaryIssue[];
  readonly usage: CallSummaryUsage;
  readonly wire: CallSummaryWireGeneration;
}

export interface CallSummaryReadyOutcome extends CallSummaryOutcomeBase {
  readonly status: "ready";
  readonly summary: CallSummary;
}

export interface CallSummaryInvalidOutcome extends CallSummaryOutcomeBase {
  readonly status: "invalid";
  readonly issues: readonly CallSummaryIssue[];
}

export type CallSummaryOutcome = CallSummaryReadyOutcome | CallSummaryInvalidOutcome;

export type CallSummaryParticipantKind = "member" | "guest" | "agent";

export interface CallSummarySourceParticipant {
  readonly id: string;
  readonly kind: CallSummaryParticipantKind;
  readonly memberId: string | null;
  readonly personId?: string | null;
  readonly personMemberId?: string | null;
  readonly name: string;
  readonly email: string | null;
  readonly joinedAtMs: number | null;
  readonly createdAtMs: number;
}

export interface CallSummarySourceChatMessage {
  readonly participantId: string;
  readonly atMs: number;
  readonly text: string;
}

export interface CallSummarySourceSegment {
  readonly seq: number;
  readonly participantId: string;
  readonly startMs: number;
  readonly text: string;
}

export interface CallSummarySourceLiveItem {
  readonly kind: CallSummaryLiveItemKind;
  readonly seq: number;
  readonly ownerParticipantId: string | null;
  readonly ownerSetOnCall: boolean;
  readonly struck: boolean;
  readonly addresseeName: string | null;
  readonly text: string;
}

export interface CallSummarySource {
  readonly workspaceName: string;
  readonly callTitle: string | null;
  readonly callDate: string | null;
  readonly workspaceEmailDomain: string | null;
  readonly creatorMemberId: string;
  readonly participants: readonly CallSummarySourceParticipant[];
  readonly chat: readonly CallSummarySourceChatMessage[];
  readonly segments: readonly CallSummarySourceSegment[];
  readonly liveItems: readonly CallSummarySourceLiveItem[];
  readonly timelineOriginMs: number;
  readonly durationSeconds: number;
}

export interface CallSummaryCreator {
  readonly id: string;
  readonly userId: string;
}

export interface PersistedCallTranscript {
  readonly transcriptVersion: number;
  readonly timelineOriginMs: number;
  readonly segmentCount: number;
  readonly degraded: boolean;
}

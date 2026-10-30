import type { ChatMessage, People, StructuringTask } from "@reintersect/chat-structuring/contract";
import type {
  ActedMessage,
  AgreedCandidate,
  SettledAsk,
  TimedReaction,
  WaitingEvidence,
} from "@reintersect/chat-structuring/status";
import type { Option, Schema } from "effect";
import type { ProviderRoute } from "#circleChat/route/types";

export interface DmPair {
  readonly memberAId: string;
  readonly memberBId: string;
  readonly organizationId: string;
  readonly pairKey: string;
}

export interface DmPairStateSnapshot {
  readonly id: string;
  readonly waitingOnMemberIds: ReadonlyArray<string>;
  readonly waitingEvidenceMessageIds: ReadonlyArray<string>;
  readonly waitingSince: Option.Option<number>;
  readonly agreedMessageId: string | null;
  readonly agreedAtMs: number | null;
  readonly agreedClearedAtMs: Option.Option<number>;
  readonly settledAskAtMs: Option.Option<number>;
  readonly settledHeardThroughMs: Option.Option<number>;
  readonly promisesThroughAt: Option.Option<Date>;
  readonly promisesThroughId: Option.Option<string>;
  readonly revision: number;
}

export interface DmWindow {
  readonly pair: DmPair;
  readonly messages: ReadonlyArray<ChatMessage>;
  readonly reactions: ReadonlyArray<TimedReaction>;
  readonly people: People;
}

export interface DmStructure {
  readonly acted: ReadonlyArray<ActedMessage>;
  readonly waitingOn: ReadonlyArray<string>;
  readonly evidence: ReadonlyArray<WaitingEvidence>;
  readonly ask: Option.Option<SettledAsk>;
}

export interface DmAgreement {
  readonly candidate: AgreedCandidate;
  readonly statement: string;
  readonly evidenceMessageIds: ReadonlyArray<string>;
  readonly agreedAtMs: number;
}

export type StructureTiming = "live" | "history";

export type DmStructureSkipReason = "flag_off" | "no_messages" | "missing_members";

export type DmImportHistorySkipReason = DmStructureSkipReason | "shadow" | "already_structured";

export type DmImportHistoryResult =
  | { readonly _tag: "Skipped"; readonly reason: DmImportHistorySkipReason }
  | { readonly _tag: "Structured"; readonly promises: number; readonly status: boolean };

export type DmTaskScope = "dm" | "circleChat" | "call";

export interface DmTaskContext {
  readonly organizationId: string;
  readonly task: StructuringTask;
  readonly scope: DmTaskScope;
  readonly pass: string;
  readonly privacy: boolean;
}

export type DmTaskCall = "initial" | "repair";

export interface DmTaskScopeIds {
  readonly pairMemberAId: string | null;
  readonly pairMemberBId: string | null;
  readonly pairStateRevision: number | null;
  readonly teamId: string | null;
  readonly callId: string | null;
  readonly promiseId: string | null;
  readonly aliases: Readonly<Record<string, string>>;
}

export interface DmTaskSubject extends DmTaskScopeIds {
  readonly input: unknown;
  readonly messageIds: ReadonlyArray<string>;
}

export interface DmModelRequest<A, I extends Record<string, unknown>> {
  readonly route: ProviderRoute;
  readonly context: DmTaskContext;
  readonly prompt: string;
  readonly schema: Schema.Schema<A, I>;
  readonly promptName: string;
  readonly promptVersion: string;
  readonly call: DmTaskCall;
}

export interface DmModelResponse<A> {
  readonly value: Option.Option<A>;
  readonly costUsd: Option.Option<number>;
}

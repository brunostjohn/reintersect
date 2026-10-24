import type { CircleAgentLevel } from "@reintersect/effect/schema";
import type { HashSet, Option } from "effect";
import type { ProactiveTaskOutcome } from "#circleChat/proactive/budgets";
import type { DetectionAct, DetectionResult, JevThresholds } from "#circleChat/proactive/types";
import type { CircleScope, StructuringMessage } from "#circleChat/types";
import { Data } from "effect";

export type AmbientSignal = "ask" | "revisit" | "incident" | "to_agent";

export interface AmbientJevAnswers {
  readonly ask: number;
  readonly revisit: number;
  readonly incident: number;
  readonly to_agent: number;
  readonly handled: number;
  readonly social: number;
}

export interface AmbientJevVerdict {
  readonly answers: AmbientJevAnswers;
  readonly model: string;
  readonly inputTokens: number;
  readonly latencyMs: number;
}

export interface AmbientWindowBounds {
  readonly fromMs: number;
  readonly throughMs: number;
}

export interface WindowMessage {
  readonly id: string;
  readonly postId: string;
  readonly authorMemberId: Option.Option<string>;
  readonly atMs: number;
}

export interface AmbientConversation {
  readonly postId: string;
  readonly messageIds: HashSet.HashSet<string>;
  readonly anchor: WindowMessage;
}

export interface AmbientConversationContext {
  readonly title: string;
  readonly decided: Option.Option<string>;
  readonly messages: ReadonlyArray<StructuringMessage>;
}

export type AmbientJevFailureOutcome = "unavailable" | "failed";

export type AmbientCheck = Data.TaggedEnum<{
  Answered: {
    readonly conversation: AmbientConversation;
    readonly verdict: AmbientJevVerdict;
    readonly privacy: boolean;
  };
  Failed: {
    readonly conversation: AmbientConversation;
    readonly outcome: AmbientJevFailureOutcome;
    readonly reason: string;
    readonly privacy: boolean;
  };
}>;

export const AmbientCheck = Data.taggedEnum<AmbientCheck>();

export type AmbientAct = Extract<DetectionAct, "ask" | "revisit" | "incident">;

export interface AmbientLook {
  readonly conversation: AmbientConversation;
  readonly signal: AmbientSignal;
  readonly score: number;
  readonly act: AmbientAct;
}

export interface AmbientPolicy {
  readonly scope: CircleScope;
  readonly level: CircleAgentLevel;
  readonly thresholds: JevThresholds;
}

export type AmbientClosedReason = "disabled" | "circle" | "mentions" | "agent_off" | "pool";

export interface AmbientCappedPolicy extends AmbientPolicy {
  readonly reason: string;
}

export type AmbientGate = Data.TaggedEnum<{
  Open: AmbientPolicy;
  Capped: AmbientCappedPolicy;
  Closed: { readonly reason: AmbientClosedReason };
}>;

export const AmbientGate = Data.taggedEnum<AmbientGate>();

export type AmbientLoggedVerdict = Extract<ProactiveTaskOutcome, "below" | "jev_failed" | "budget">;

export type AmbientPassResult = Data.TaggedEnum<{
  Closed: { readonly reason: AmbientClosedReason };
  // biome-ignore lint/complexity/noBannedTypes: Data.TaggedEnum spells a field-less variant as {}.
  Quiet: {};
  Logged: { readonly verdict: AmbientLoggedVerdict; readonly logId: string };
  Detected: { readonly look: AmbientLook; readonly result: DetectionResult };
}>;

export const AmbientPassResult = Data.taggedEnum<AmbientPassResult>();

import type { ConversationCard } from "@reintersect/chat-structuring/contract";
import type { ConversationPhase, ProactiveCase } from "@reintersect/effect/schema/circleChat";
import type { Option } from "effect";
import type { CircleScope, CircleSkipReason } from "#circleChat/types";
import type { ProactiveCandidate } from "./candidate.ts";

export type ProactiveSilentReason =
  | "missing_message"
  | "no_decision"
  | "no_candidate"
  | "not_a_question"
  | "answered"
  | "no_knowledge"
  | "moving"
  | "rejected"
  | "check_failed";

export type RateLimitReason = "daily_cap" | "too_soon" | "case_cooldown" | "already_spoken";

export interface ProactiveSpeech {
  readonly text: string;
  readonly decisionId: Option.Option<string>;
  readonly relatedPostId: Option.Option<string>;
  readonly citations: ReadonlyArray<string>;
  readonly keys: ReadonlyArray<string>;
}

export type ProactiveVerdict =
  | { readonly _tag: "Speak"; readonly speech: ProactiveSpeech }
  | { readonly _tag: "Silent"; readonly reason: ProactiveSilentReason };

export interface ProactiveCall {
  readonly provider: string;
  readonly pipeline: string;
  readonly model: Option.Option<string>;
  readonly promptVersion: string;
  readonly costUsd: Option.Option<number>;
  readonly latencyMs: Option.Option<number>;
  readonly fallbackReason: Option.Option<string>;
}

export type ProactiveCheckFailure = "failed" | "unavailable";

export interface ProactiveCheck {
  readonly input: unknown;
  readonly answer: Option.Option<unknown>;
  readonly call: ProactiveCall;
  readonly failure: Option.Option<ProactiveCheckFailure>;
  readonly verdict: ProactiveVerdict;
}

export interface ProactiveCard {
  readonly postId: string;
  readonly teamId: string;
  readonly titleText: string;
  readonly phase: ConversationPhase;
  readonly phaseChangedAtMs: number;
  readonly lastMessageAtMs: number;
  readonly revision: number;
  readonly decided: boolean;
  readonly agreedMessageId: string | null;
  readonly agreedAtMs: number | null;
}

export interface ProactiveContext {
  readonly circle: CircleScope;
  readonly card: ProactiveCard;
  readonly conversation: ConversationCard;
  readonly requestKey: string;
  readonly nowMs: number;
  readonly privacy: boolean;
}

export interface SpokenEntry {
  readonly proactiveCase: ProactiveCase;
  readonly postId: string;
  readonly atMs: number;
}

export type ProactiveLogVerdict = "posted" | "would_speak" | "silent" | "rate_limited" | "failed";

export type ProactiveSkipReason =
  | CircleSkipReason
  | "missing_conversation"
  | "rate_limited_before_check";

export type ProactiveResult =
  | { readonly _tag: "Skipped"; readonly reason: ProactiveSkipReason }
  | { readonly _tag: "Checked"; readonly verdict: ProactiveLogVerdict };

export interface VerifyProactiveCandidateOptions {
  readonly teamId: string;
  readonly requestKey: string;
  readonly candidate: ProactiveCandidate;
}

export interface CircleCandidate {
  readonly teamId: string;
  readonly candidate: ProactiveCandidate;
}

import type { ProactiveOutcome } from "@reintersect/database/generatedClient";
import type { CircleAgentLevel, ProactiveLane as ScheduledLane } from "@reintersect/effect/schema";
import type { ConversationPhase, ProactiveCase } from "@reintersect/effect/schema/circleChat";
import type { Array, Duration, HashSet, Option } from "effect";
import type { CircleScope, StructuringMessage } from "#circleChat/types";
import type { ProactiveCandidate } from "./candidate.ts";
import type { ReopensAnswerSchema, SameTopicAnswerSchema } from "./prompts.ts";
import { Data } from "effect";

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
  readonly agreedStatement: string | null;
}

export type ProactiveLevel = Exclude<CircleAgentLevel, "mentions">;

export type ProactiveScene = Extract<
  ProactiveCase,
  "reopens" | "triage" | "call_recall" | "follow_up" | "who_knows" | "stuck"
>;

export interface JevThresholds {
  readonly look: number;
  readonly handledMax: number;
  readonly socialMax: number;
}

export interface ConversationPostLimit {
  readonly count: number;
  readonly per: Duration.Duration;
}

export interface LevelPolicy {
  readonly lookPrecisionTarget: number;
  readonly jevThresholds: JevThresholds;
  readonly scenes: HashSet.HashSet<ProactiveScene>;
  readonly whoKnowsDelay: Duration.Duration;
  readonly stuckNudge: Option.Option<Duration.Duration>;
  readonly turnsPerCircleDay: number;
  readonly postsPerCircleDay: number;
  readonly minSpacing: Duration.Duration;
  readonly postsPerConversation: ConversationPostLimit;
  readonly overlapMinConfidence: number;
}

export type ProactiveLane = "ambient" | "overlap";

export type ProactiveBudgetStage = "detection" | "commit";

export type ProactiveBudgetReason =
  | "circle_turns"
  | "circle_posts"
  | "spacing"
  | "conversation"
  | "workspace_posts"
  | "workspace_turns"
  | "overlap_openings"
  | "person_mentions";

export type ProactiveBudget =
  | { readonly allowed: true }
  | { readonly allowed: false; readonly reason: ProactiveBudgetReason };

export interface ProactivePostEntry {
  readonly teamId: string;
  readonly postId: Option.Option<string>;
  readonly messageId: string;
  readonly kind: ProactiveCase;
  readonly mentionedMemberIds: ReadonlyArray<string>;
  readonly atMs: number;
}

export interface MentionableMembers {
  readonly mentionable: ReadonlyArray<string>;
  readonly blocked: ReadonlyArray<string>;
}

export interface ScoredPost {
  readonly kind: ProactiveCase;
  readonly outcome: ProactiveOutcome;
  readonly postedAtMs: number;
  readonly signalAtMs: number;
  readonly mentionedMemberIds: ReadonlyArray<string>;
  readonly dismissedByMemberId: Option.Option<string>;
}

export interface Calibration {
  readonly effective: CircleAgentLevel;
  readonly quietKinds: HashSet.HashSet<ProactiveCase>;
  readonly steps: number;
}

export interface CircleCalibration {
  readonly effectiveLevel: (configured: CircleAgentLevel) => CircleAgentLevel;
  readonly quietKinds: HashSet.HashSet<ProactiveCase>;
  readonly quietPeople: HashSet.HashSet<string>;
}

export type DetectionLane = ScheduledLane;

export type DetectionAct = "ask" | "revisit" | "incident" | "stuck" | "unanswered" | "follow_up";

export interface DetectionCircle {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
}

export interface DetectionSubject {
  readonly postId: string;
  readonly circle: DetectionCircle;
  readonly card: ProactiveCard;
  readonly title: string;
  readonly anchor: Option.Option<StructuringMessage>;
  readonly queryText: string;
  readonly permalink: string;
}

export interface DecisionEvidence {
  readonly decisionId: string;
  readonly postId: string;
  readonly circle: DetectionCircle;
  readonly title: string;
  readonly summary: string;
  readonly decidedAtMs: number;
  readonly participantIds: ReadonlyArray<string>;
  readonly permalink: string;
  readonly score: number;
}

export interface ConversationEvidence {
  readonly postId: string;
  readonly circle: DetectionCircle;
  readonly title: string;
  readonly topParticipantIds: ReadonlyArray<string>;
  readonly permalink: string;
  readonly score: number;
}

export interface CallEvidence {
  readonly callId: string;
  readonly segmentId: string;
  readonly postId: string;
  readonly title: string;
  readonly text: string;
  readonly speakerName: Option.Option<string>;
  readonly speakerProbable: boolean;
  readonly speakerMemberId: Option.Option<string>;
  readonly permalink: string;
  readonly score: number;
}

export interface SearchEvidence {
  readonly decisions: ReadonlyArray<DecisionEvidence>;
  readonly conversations: ReadonlyArray<ConversationEvidence>;
  readonly calls: ReadonlyArray<CallEvidence>;
}

export type LeadSource = Data.TaggedEnum<{
  Decision: { readonly title: string; readonly permalink: string };
  Conversation: { readonly title: string; readonly permalink: string };
  Call: { readonly title: string; readonly permalink: string };
  Waiting: { readonly sinceMs: number };
}>;

export const LeadSource = Data.taggedEnum<LeadSource>();

export interface PersonLead {
  readonly memberId: string;
  readonly score: number;
  readonly source: LeadSource;
}

export type StuckEvidence = Data.TaggedEnum<{
  Agreed: {
    readonly sinceMs: number;
    readonly messageId: Option.Option<string>;
    readonly statement: Option.Option<string>;
  };
  Waiting: { readonly sinceMs: number; readonly memberIds: ReadonlyArray<string> };
}>;

export const StuckEvidence = Data.taggedEnum<StuckEvidence>();

export type SceneCandidate = Data.TaggedEnum<{
  reopens: {
    readonly strength: number;
    readonly message: StructuringMessage;
    readonly decisions: Array.NonEmptyReadonlyArray<DecisionEvidence>;
  };
  who_knows: {
    readonly strength: number;
    readonly leads: Array.NonEmptyReadonlyArray<PersonLead>;
  };
  triage: {
    readonly strength: number;
    readonly messageId: string;
    readonly authorMemberId: Option.Option<string>;
  };
  call_recall: { readonly strength: number; readonly segment: CallEvidence };
  follow_up: { readonly strength: number; readonly noteId: string; readonly text: string };
  stuck: { readonly strength: number; readonly stuck: StuckEvidence };
}>;

export const SceneCandidate = Data.taggedEnum<SceneCandidate>();

export interface BriefLine {
  readonly text: string;
  readonly citation: Option.Option<string>;
  readonly required: boolean;
}

export interface DetectionSignals {
  readonly subject: DetectionSubject;
  readonly scenes: ReadonlyArray<SceneCandidate>;
  readonly leads: ReadonlyArray<PersonLead>;
  readonly privacy: boolean;
}

export interface GatherSignalsOptions {
  readonly scope: CircleScope;
  readonly postId: string;
  readonly anchorMessageId: Option.Option<string>;
  readonly act: DetectionAct;
  readonly audienceCircleIds: ReadonlyArray<string>;
}

export interface DetectAndScheduleOptions {
  readonly lane: DetectionLane;
  readonly scope: CircleScope;
  readonly postId: string;
  readonly anchorMessageId: Option.Option<string>;
  readonly act: DetectionAct;
  readonly connectionMemberId: Option.Option<string>;
  readonly evidence?: ReadonlyArray<BriefLine>;
}

export type GateSkipReason = "mentions" | "voice" | "spend" | ProactiveBudgetReason;

export type DetectionSkipReason =
  | "disabled"
  | GateSkipReason
  | "no_signal"
  | "judge_rejected"
  | "judged_recently"
  | "judge_failed";

export type DetectionResult = Data.TaggedEnum<{
  Scheduled: { readonly detectionId: string; readonly scene: ProactiveScene };
  Skipped: { readonly reason: DetectionSkipReason };
  Duplicate: { readonly detectionId: string; readonly scene: ProactiveScene };
  Unavailable: { readonly detectionId: string; readonly scene: ProactiveScene };
}>;

export const DetectionResult = Data.taggedEnum<DetectionResult>();

export type JudgeFailure = "failed" | "unavailable" | "missing";

export interface JudgeCall {
  readonly provider: string;
  readonly model: Option.Option<string>;
  readonly promptVersion: string;
  readonly costUsd: Option.Option<number>;
  readonly latencyMs: number;
  readonly fallbackReason: Option.Option<string>;
}

export type JudgeResult<A> =
  | { readonly _tag: "Judged"; readonly answer: A; readonly call: JudgeCall }
  | {
      readonly _tag: "JudgeFailed";
      readonly failure: JudgeFailure;
      readonly call: Option.Option<JudgeCall>;
    };

export type ReopensAnswer = typeof ReopensAnswerSchema.Type;

export type SameTopicAnswer = typeof SameTopicAnswerSchema.Type;

export type DetectionGate = Data.TaggedEnum<{
  Open: { readonly level: ProactiveLevel; readonly calibration: CircleCalibration };
  Closed: { readonly reason: GateSkipReason };
}>;

export const DetectionGate = Data.taggedEnum<DetectionGate>();

export type JudgedScene = Data.TaggedEnum<{
  Accepted: {
    readonly scene: SceneCandidate;
    readonly call: Option.Option<JudgeCall>;
    readonly reopens: Option.Option<ReopensAnswer>;
  };
  Rejected: {
    readonly reason: "judge_rejected" | "judged_recently" | "judge_failed";
    readonly call: Option.Option<JudgeCall>;
  };
}>;

export const JudgedScene = Data.taggedEnum<JudgedScene>();

export interface SweepCandidate {
  readonly teamId: string;
  readonly candidate: ProactiveCandidate;
  readonly sinceMs: number;
}

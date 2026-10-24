import type { ConversationPhase } from "@reintersect/effect/schema/circleChat";
import type { Option } from "effect";
import type { UnpromptedScheduleOutcome } from "#circleAgent/unpromptedTypes";
import type { JudgeCall, ProactiveLevel, SameTopicAnswer } from "#circleChat/proactive/types";
import type { CircleScope, CircleSkipReason } from "#circleChat/types";
import { Data, Schema } from "effect";
import { ProactiveTaskOutcomeSchema } from "#circleChat/proactive/budgets";
import { SameTopicAnswerSchema } from "#circleChat/proactive/prompts";

export interface OverlapSideView {
  readonly circleName: string;
  readonly title: string;
  readonly summary: Option.Option<string>;
  readonly permalink: string;
}

export interface OverlapSide {
  readonly scope: CircleScope;
  readonly level: ProactiveLevel;
  readonly postId: string;
  readonly createdAtMs: number;
  readonly view: OverlapSideView;
}

export interface OverlapSource extends OverlapSide {
  readonly queryText: string;
}

export type LiveCandidate = Omit<OverlapCandidate, "level">;

export interface OverlapCandidate extends OverlapSide {
  readonly score: number;
}

export interface PostHit {
  readonly postId: string;
  readonly score: number;
}

export interface CardAuthor {
  readonly memberId: string;
  readonly messageCount: number;
}

export interface SourceCard {
  readonly phase: ConversationPhase;
  readonly lastMessageAtMs: number;
  readonly authors: ReadonlyArray<CardAuthor>;
}

export type OverlapIneligibleReason =
  | CircleSkipReason
  | "disabled"
  | "agent_off"
  | "private"
  | "external"
  | "mentions"
  | "missing_card"
  | "phase"
  | "stale"
  | "thin";

export interface OverlapDrivers {
  readonly source: ReadonlyArray<string>;
  readonly other: ReadonlyArray<string>;
}

export const DriverSkipSchema = Schema.Literal("same_driver", "no_drivers");

export type DriverSkip = typeof DriverSkipSchema.Type;

export const PairResultSchema = Schema.Union(
  SameTopicAnswerSchema.fields.relation,
  DriverSkipSchema,
  Schema.Literal("judge_failed"),
);

export type PairResult = typeof PairResultSchema.Type;

export const PairEntrySchema = Schema.Struct({
  postId: Schema.String,
  teamId: Schema.String,
  score: Schema.Number,
  result: PairResultSchema,
  confidence: Schema.NullOr(Schema.Number),
  threshold: Schema.NullOr(Schema.Number),
});

export type PairEntry = typeof PairEntrySchema.Type;

export const OverlapLogInputSchema = Schema.Struct({
  source: Schema.Struct({ teamId: Schema.String, postId: Schema.String }),
  candidates: Schema.Array(
    Schema.Struct({ teamId: Schema.String, postId: Schema.String, score: Schema.Number }),
  ),
  pairs: Schema.Array(PairEntrySchema),
});

export type OverlapLogInput = typeof OverlapLogInputSchema.Type;

export const OverlapVerdictSchema = Schema.Struct({
  verdict: ProactiveTaskOutcomeSchema,
  reason: Schema.String,
});

export type OverlapVerdict = typeof OverlapVerdictSchema.Type;

export interface PairTrail {
  readonly pairs: ReadonlyArray<PairEntry>;
  readonly calls: ReadonlyArray<JudgeCall>;
}

export type OverlapMatch = Data.TaggedEnum<{
  Looking: PairTrail;
  Matched: PairTrail & {
    readonly other: OverlapCandidate;
    readonly answer: SameTopicAnswer;
    readonly threshold: number;
    readonly drivers: OverlapDrivers;
  };
  JudgeFailed: PairTrail;
}>;

export const OverlapMatch = Data.taggedEnum<OverlapMatch>();

export type OverlapResult = Data.TaggedEnum<{
  Ineligible: { readonly reason: OverlapIneligibleReason };
  Skipped: { readonly detectionId: string; readonly verdict: OverlapVerdict };
  Scheduled: { readonly detectionId: string; readonly outcome: UnpromptedScheduleOutcome };
}>;

export const OverlapResult = Data.taggedEnum<OverlapResult>();

export type OverlapBlock =
  | "linked"
  | "dismissed_link"
  | "dismissed"
  | "shared_active"
  | "judged_recently"
  | "recent"
  | "quiet";

export interface OverlapNote {
  readonly postId: string;
  readonly relatedPostId: string;
  readonly messageId: string;
  readonly atMs: number;
  readonly rejected: boolean;
}

export interface PairGrowth {
  readonly source: number;
  readonly other: number;
}

export interface PairHistory {
  readonly linked: boolean;
  readonly dismissedLink: boolean;
  readonly notes: ReadonlyArray<Pick<OverlapNote, "atMs" | "rejected">>;
  readonly sharedActive: boolean;
  readonly judgedAtMs: ReadonlyArray<number>;
  readonly growth: Option.Option<PairGrowth>;
}

export interface PassLogRow {
  readonly input: unknown;
  readonly createdAt: Date;
}

export interface JudgedPair {
  readonly postIds: readonly [string, string];
  readonly result: PairResult;
  readonly atMs: number;
}

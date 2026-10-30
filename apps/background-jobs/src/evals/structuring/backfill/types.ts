import type {
  BatchLog,
  LabelChange,
  LabelEntry,
  PassResult,
  PassTimes,
  PlacementRequest,
} from "@reintersect/chat-structuring/simulate";
import type { ModelProvider } from "@reintersect/database";
import type { ReasoningEffort } from "#ai";
import type { AssignModelOutput } from "#circleChat/prompts/assign";
import type { StructuringPrompt } from "#circleChat/prompts/cache";
import type { NewConversationHint } from "#circleChat/types";
import type { CorpusSelection } from "#evals/structuring/types";
import { type Effect, type HashSet, type Option, Schema } from "effect";

export type BackfillPass = "place" | "recheck";

export const SubscriptionEffortSchema = Schema.Literal("low", "medium", "high", "xhigh");

export type SubscriptionEffort = typeof SubscriptionEffortSchema.Type;

export interface SubscriptionBackfillRoute {
  readonly _tag: "Subscription";
  readonly provider: ModelProvider;
  readonly model: string;
  readonly reasoning: SubscriptionEffort;
}

export type BackfillRoute = SubscriptionBackfillRoute | { readonly _tag: "OpenRouter" };

export interface BackfillRunOptions extends CorpusSelection {
  readonly batch: number;
  readonly streamWindow: number;
  readonly route: BackfillRoute;
  readonly dryRun: boolean;
  readonly allowPaid: boolean;
  readonly concurrency: number;
  readonly weights: Option.Option<string>;
  readonly out: Option.Option<string>;
  readonly scorerDirectory: string;
  readonly parity: boolean;
  readonly scripts: ReadonlyArray<string>;
}

export interface BackfillCompareOptions {
  readonly a: string;
  readonly b: string;
}

export type BackfillCommand =
  | { readonly _tag: "assignBackfill"; readonly options: BackfillRunOptions }
  | { readonly _tag: "assignCompare"; readonly options: BackfillCompareOptions };

export const BackfillRouteIdentitySchema = Schema.Struct({
  kind: Schema.Literal("subscription", "openrouter"),
  provider: Schema.String,
  model: Schema.String,
  reasoning: Schema.Struct({ place: Schema.String, recheck: Schema.String }),
});

export interface BackfillRouteLabel {
  readonly kind: "subscription" | "openrouter";
  readonly provider: string;
  readonly model: string;
  readonly reasoning: Readonly<Record<BackfillPass, ReasoningEffort>>;
}

export class BackfillCallError extends Schema.TaggedError<BackfillCallError>()(
  "BackfillCallError",
  { reason: Schema.String },
) {}

export class BackfillRouteError extends Schema.TaggedError<BackfillRouteError>()(
  "BackfillRouteError",
  { message: Schema.String },
) {}

export interface CallUsage {
  readonly inputTokens: Option.Option<number>;
  readonly cachedInputTokens: Option.Option<number>;
  readonly outputTokens: Option.Option<number>;
  readonly reasoningTokens: Option.Option<number>;
}

export interface AssignAnswer {
  readonly outcome: "answered" | "malformed";
  readonly value: AssignModelOutput;
  readonly usage: CallUsage;
  readonly costUsd: Option.Option<number>;
}

export interface AssignCall {
  readonly prompt: StructuringPrompt;
  readonly pass: BackfillPass;
}

export interface AssignModel<R> extends BackfillRouteLabel {
  readonly generate: (call: AssignCall) => Effect.Effect<AssignAnswer, BackfillCallError, R>;
}

export interface BackfillAnswer {
  readonly result: PassResult;
  readonly failedIds: ReadonlyArray<string>;
  readonly newConversations: ReadonlyArray<NewConversationHint>;
}

export interface BackfillBatch {
  readonly request: PlacementRequest;
  readonly pass: BackfillPass;
}

export type BackfillPlacer<E, R> = (batch: BackfillBatch) => Effect.Effect<BackfillAnswer, E, R>;

export interface CircleBackfill {
  readonly labels: ReadonlyMap<string, LabelEntry>;
  readonly titles: ReadonlyMap<string, string>;
  readonly attempted: HashSet.HashSet<string>;
  readonly changes: ReadonlyArray<LabelChange>;
  readonly passTimes: ReadonlyMap<string, PassTimes>;
  readonly batches: ReadonlyArray<BatchLog>;
  readonly escalated: HashSet.HashSet<string>;
  readonly violations: number;
  readonly step: number;
}

export interface BackfillCallRecord {
  readonly kind: "initial" | "repair";
  readonly outcome: "answered" | "malformed" | "failed";
  readonly aliasErrors: number;
  readonly usage: CallUsage;
  readonly costUsd: Option.Option<number>;
  readonly latencyMs: number;
  readonly failure: Option.Option<string>;
}

export interface BackfillBatchRecord {
  readonly scriptId: string;
  readonly circleId: string;
  readonly pass: BackfillPass;
  readonly targets: number;
  readonly contextLines: number;
  readonly cards: number;
  readonly unplaced: number;
  readonly calls: ReadonlyArray<BackfillCallRecord>;
}

import type { ModelProvider } from "@reintersect/database";
import type { CircleAgentOutcome, CircleAgentTurn } from "@reintersect/database/generatedClient";
import type { ModelAccountOwnerKind } from "@reintersect/effect/schema";
import type {
  CircleAgentPoolFallbackReason,
  CircleAgentTurnFailureReason,
  ConnectedToolsSearchActor,
} from "@reintersect/effect/services";
import type { Tool as AiSdkTool } from "ai";
import type { Effect, Either, Option, Record } from "effect";
import type { TurnUser } from "#ai/agentTurnContext";
import type { agentWritesPaused } from "#services/agentWriteGate";
import type { loadCircleAgentContext } from "./context";
import type { CircleAgentContext } from "./contextTypes";
import type {
  CircleAgentLoopResult,
  CircleAgentModelResolution,
  CircleAgentModelRoute,
  CircleAgentModelUnavailableError,
} from "./loopTypes";
import type { nextCircleAgentRoute, resolveCircleAgentModel } from "./model";
import type { CircleAgentChoice } from "./outcomeTools";
import type { CircleAgentRunAttempt, CircleAgentTurnEnding } from "./turnOutcomeTypes";
import type { CircleAgentPlan, claimTurn } from "./turnState";
import type { findCircleAgentWorkspace, runCircleAgentModel } from "./turnSteps";
import { Context, Data, Schema } from "effect";

export const CircleAgentTurnPayload = Schema.Struct({
  postId: Schema.String,
  sourceReplyId: Schema.NullOr(Schema.String),
  triggeredByMemberId: Schema.String,
  mode: Schema.Literal("explicit", "implicit"),
  repliesToId: Schema.NullOr(Schema.String),
});

export type CircleAgentTurnPayload = typeof CircleAgentTurnPayload.Type;

export interface CircleAgentWorkspace {
  readonly organizationId: string;
  readonly circleId: string;
}

export type CircleAgentLoadedContext = Effect.Effect.Success<
  ReturnType<typeof loadCircleAgentContext>
>;

export type CircleAgentConnections = Option.Option<Record<string, AiSdkTool>>;

export interface RunCircleAgentModelOptions {
  readonly turnId: string;
  readonly mode: CircleAgentTurn["trigger"];
  readonly context: CircleAgentContext;
  readonly route: CircleAgentModelRoute;
  readonly connections: CircleAgentConnections;
  readonly connectionActor: ConnectedToolsSearchActor;
  readonly memberSubscription: boolean;
}

export type CircleAgentModelRouteResolution = Either.Either<
  CircleAgentModelResolution,
  CircleAgentModelUnavailableError
>;

export interface CircleAgentModelRun {
  readonly loop: CircleAgentLoopResult;
  readonly choice: Option.Option<CircleAgentChoice>;
}

type WorkspaceError = Effect.Effect.Error<ReturnType<typeof findCircleAgentWorkspace>>;

type PausedError = Effect.Effect.Error<typeof agentWritesPaused>;

type ContextError = Effect.Effect.Error<ReturnType<typeof loadCircleAgentContext>>;

type ModelRouteError = Effect.Effect.Error<ReturnType<typeof resolveCircleAgentModel>>;

type ModelRunError = Effect.Effect.Error<ReturnType<typeof runCircleAgentModel>>;

export interface CircleAgentTurnStepsService {
  readonly findWorkspace: (
    postId: string,
  ) => Effect.Effect<Option.Option<CircleAgentWorkspace>, WorkspaceError>;
  readonly agentsPaused: Effect.Effect<boolean, PausedError>;
  readonly loadContext: (
    options: Parameters<typeof loadCircleAgentContext>[0],
  ) => Effect.Effect<CircleAgentLoadedContext, ContextError>;
  readonly resolveModel: (
    options: Parameters<typeof resolveCircleAgentModel>[0],
  ) => Effect.Effect<CircleAgentModelResolution, ModelRouteError>;
  readonly nextRoute: (
    options: Parameters<typeof nextCircleAgentRoute>[0],
  ) => Effect.Effect<Option.Option<CircleAgentModelRoute>>;
  readonly loadConnections: (options: {
    readonly user: TurnUser;
    readonly connectedCircle: boolean;
  }) => Effect.Effect<CircleAgentConnections>;
  readonly runModel: (
    options: RunCircleAgentModelOptions,
  ) => Effect.Effect<CircleAgentModelRun, ModelRunError>;
}

export class CircleAgentTurnSteps extends Context.Tag(
  "@reintersect/background-jobs/CircleAgentTurnSteps",
)<CircleAgentTurnSteps, CircleAgentTurnStepsService>() {}

export interface CircleAgentModelStats {
  readonly provider: ModelProvider;
  readonly steps: number;
  readonly toolCalls: number;
  readonly owner: ModelAccountOwnerKind;
  readonly poolFallbackReason: Option.Option<CircleAgentPoolFallbackReason>;
}

export interface CircleAgentModelTurn {
  readonly ending: CircleAgentTurnEnding;
  readonly model: Option.Option<CircleAgentModelStats>;
  readonly connectionsAvailable: boolean;
}

export interface CircleAgentTurnSummary {
  readonly outcome: CircleAgentOutcome;
  readonly failureReason: Option.Option<CircleAgentTurnFailureReason>;
  readonly run: Option.Option<CircleAgentRunAttempt>;
  readonly model: Option.Option<CircleAgentModelStats>;
  readonly connectionsAvailable: boolean;
}

export type CircleAgentClaimedTurn = Effect.Effect.Success<ReturnType<typeof claimTurn>>;

export type CircleAgentTurnProgress = "settled" | "waiting";

export type CircleAgentTurnPath = Data.TaggedEnum<{
  Settled: { readonly ending: CircleAgentTurnEnding };
  ReplayPlan: { readonly plan: CircleAgentPlan };
  Superseded: Record.ReadonlyRecord<never, never>;
  RunModel: Record.ReadonlyRecord<never, never>;
}>;

export const CircleAgentTurnPath = Data.taggedEnum<CircleAgentTurnPath>();

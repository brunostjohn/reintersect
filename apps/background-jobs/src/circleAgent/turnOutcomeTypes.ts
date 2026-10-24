import type {
  CircleAgentOutcome,
  CircleAgentTurn,
  ConversationType,
} from "@reintersect/database/generatedClient";
import type { CircleAgentTurnFailureReason } from "@reintersect/effect/services";
import type { Option, Record } from "effect";
import type { FiledRequest, FileStatusRequestOptions } from "#circleAgent/conversationStatus/types";
import type {
  DeliverPrivatelyOptions,
  ReplyDelivery,
  ResolveReplyDeliveryOptions,
} from "#circleAgent/dmReach/index";
import type { ScheduleCircleCallOptions, StagedCall } from "./callTypes";
import type {
  CircleAgentCircle,
  CircleAgentMember,
  CircleAgentPromptedContext,
} from "./contextTypes";
import type { CircleAgentModelUnavailableReason } from "./loopTypes";
import type { CircleAgentChatOrigin, CircleAgentChoice } from "./outcomeTools";
import type { CircleAgentActionRecord } from "./turnTypes";
import type {
  AgentRunAgentUnavailableReason,
  ChatWriteTurn,
  PostAgentReplyOptions,
  ReactToSourceOptions,
  StartCircleChatOptions,
  StartCircleDecisionOptions,
  StartCircleRunOptions,
} from "./writeTypes";
import { Context, Data, Effect, Layer } from "effect";
import { fileStatusRequest } from "#circleAgent/conversationStatus/filing";
import { deliverPrivately, resolveReplyDelivery } from "#circleAgent/dmReach/index";
import { scheduleCircleCall } from "./callWrite";
import { startCircleChat } from "./chatWrite";
import { reactToSource } from "./reactionWrite";
import { startCircleRun } from "./runWrite";
import { postAgentReply, startCircleDecision } from "./writes";

export type CircleAgentTurnEnding = Data.TaggedEnum<{
  Chose: { readonly choice: CircleAgentChoice };
  Exhausted: Record.ReadonlyRecord<never, never>;
  Silent: Record.ReadonlyRecord<never, never>;
  ModelFailed: { readonly reason: "model_failed" | "model_timeout" };
  ModelUnavailable: { readonly reason: CircleAgentModelUnavailableReason };
  Paused: Record.ReadonlyRecord<never, never>;
  ThreadBusy: Record.ReadonlyRecord<never, never>;
  Recovered: Record.ReadonlyRecord<never, never>;
  Moved: { readonly chatId: string };
}>;

export const CircleAgentTurnEnding = Data.taggedEnum<CircleAgentTurnEnding>();

export type CircleAgentOutcomeTurn = ChatWriteTurn & Pick<CircleAgentTurn, "id" | "trigger">;

export type CircleAgentOutcomeContext = Pick<
  CircleAgentPromptedContext,
  | "member"
  | "speaker"
  | "reader"
  | "audience"
  | "conversation"
  | "source"
  | "capabilities"
  | "threadBrief"
  | "emoji"
  | "roster"
  | "run"
>;

export interface CarryOutTurnOptions {
  readonly turn: CircleAgentOutcomeTurn;
  readonly context: CircleAgentOutcomeContext;
  readonly ending: CircleAgentTurnEnding;
  readonly actions: ReadonlyArray<CircleAgentActionRecord>;
  readonly memberSubscription: boolean;
}

export interface CircleAgentRunAttempt {
  readonly agent: ConversationType;
  readonly unavailable: Option.Option<AgentRunAgentUnavailableReason>;
}

export interface CircleAgentTurnResult {
  readonly outcome: CircleAgentOutcome;
  readonly failureReason: Option.Option<CircleAgentTurnFailureReason>;
  readonly run: Option.Option<CircleAgentRunAttempt>;
}

export type ReplyLead = Data.TaggedEnum<{
  Markdown: { readonly text: string };
  Line: { readonly text: string };
  Empty: Record.ReadonlyRecord<never, never>;
}>;

export const ReplyLead = Data.taggedEnum<ReplyLead>();

export type TurnStep = Data.TaggedEnum<{
  PostNothing: Record.ReadonlyRecord<never, never>;
  PostReply: { readonly lead: ReplyLead; readonly report: boolean };
  PostNoModel: {
    readonly reason: CircleAgentModelUnavailableReason;
    readonly report: boolean;
  };
  StartRun: {
    readonly lead: ReplyLead;
    readonly brief: string;
    readonly agent: ConversationType;
    readonly report: boolean;
  };
  StartDecision: { readonly report: boolean };
  React: { readonly key: string; readonly report: boolean };
  StartChat: {
    readonly message: string;
    readonly origin: CircleAgentChatOrigin;
    readonly threadRootId: string;
    readonly report: boolean;
  };
  PostPointer: { readonly chatId: string };
  PostRunReport: Record.ReadonlyRecord<never, never>;
  ScheduleCall: { readonly lead: ReplyLead; readonly call: StagedCall; readonly report: boolean };
}>;

export const TurnStep = Data.taggedEnum<TurnStep>();

export interface TurnPlan extends Pick<CircleAgentTurnResult, "outcome" | "failureReason"> {
  readonly step: TurnStep;
}

export interface TurnFacts {
  readonly trigger: CircleAgentTurn["trigger"];
  readonly memberSubscription: boolean;
  readonly changed: boolean;
  readonly decisions: boolean;
  readonly request: string;
  readonly threadRootId: string | null;
}

export interface LoadTurnReportOptions {
  readonly actions: ReadonlyArray<CircleAgentActionRecord>;
  readonly member: CircleAgentMember;
  readonly circle: CircleAgentCircle;
  readonly organizationId: string;
}

type PostAgentReplyEffect = ReturnType<typeof postAgentReply>;
type StartCircleRunEffect = ReturnType<typeof startCircleRun>;
type StartCircleDecisionEffect = ReturnType<typeof startCircleDecision>;
type ReactToSourceEffect = ReturnType<typeof reactToSource>;
type StartCircleChatEffect = ReturnType<typeof startCircleChat>;
type ScheduleCircleCallEffect = ReturnType<typeof scheduleCircleCall>;
type ResolveReplyDeliveryEffect = ReturnType<typeof resolveReplyDelivery>;
type DeliverPrivatelyEffect = ReturnType<typeof deliverPrivately>;
type FileStatusRequestEffect = ReturnType<typeof fileStatusRequest>;

export type ReplyDeliveryError = Effect.Effect.Error<ResolveReplyDeliveryEffect>;

export interface CircleAgentWritesService {
  readonly postReply: (
    options: PostAgentReplyOptions,
  ) => Effect.Effect<void, Effect.Effect.Error<PostAgentReplyEffect>>;
  readonly startRun: (
    options: StartCircleRunOptions,
  ) => Effect.Effect<void, Effect.Effect.Error<StartCircleRunEffect>>;
  readonly startDecision: (
    options: StartCircleDecisionOptions,
  ) => Effect.Effect<string, Effect.Effect.Error<StartCircleDecisionEffect>>;
  readonly react: (
    options: ReactToSourceOptions,
  ) => Effect.Effect<void, Effect.Effect.Error<ReactToSourceEffect>>;
  readonly startChat: (
    options: StartCircleChatOptions,
  ) => Effect.Effect<void, Effect.Effect.Error<StartCircleChatEffect>>;
  readonly scheduleCall: (
    options: ScheduleCircleCallOptions,
  ) => Effect.Effect<string, Effect.Effect.Error<ScheduleCircleCallEffect>>;
  readonly replyDelivery: (
    options: ResolveReplyDeliveryOptions,
  ) => Effect.Effect<ReplyDelivery, ReplyDeliveryError>;
  readonly deliverPrivately: (
    options: DeliverPrivatelyOptions,
  ) => Effect.Effect<
    Effect.Effect.Success<DeliverPrivatelyEffect>,
    Effect.Effect.Error<DeliverPrivatelyEffect>
  >;
  readonly fileRequest: (
    options: FileStatusRequestOptions,
  ) => Effect.Effect<Option.Option<FiledRequest>, Effect.Effect.Error<FileStatusRequestEffect>>;
}

export class CircleAgentWrites extends Context.Tag(
  "@reintersect/background-jobs/CircleAgentWrites",
)<CircleAgentWrites, CircleAgentWritesService>() {}

type CircleAgentWritesRequirements =
  | Effect.Effect.Context<PostAgentReplyEffect>
  | Effect.Effect.Context<StartCircleRunEffect>
  | Effect.Effect.Context<StartCircleDecisionEffect>
  | Effect.Effect.Context<ReactToSourceEffect>
  | Effect.Effect.Context<StartCircleChatEffect>
  | Effect.Effect.Context<ScheduleCircleCallEffect>
  | Effect.Effect.Context<ResolveReplyDeliveryEffect>
  | Effect.Effect.Context<DeliverPrivatelyEffect>
  | Effect.Effect.Context<FileStatusRequestEffect>;

export const CircleAgentWritesLive = Layer.effect(
  CircleAgentWrites,
  Effect.map(Effect.context<CircleAgentWritesRequirements>(), (services) => ({
    postReply: (options) => Effect.provide(postAgentReply(options), services),
    startRun: (options) => Effect.provide(startCircleRun(options), services),
    startDecision: (options) => Effect.provide(startCircleDecision(options), services),
    react: (options) => Effect.provide(reactToSource(options), services),
    startChat: (options) => Effect.provide(startCircleChat(options), services),
    scheduleCall: (options) => Effect.provide(scheduleCircleCall(options), services),
    replyDelivery: (options) => Effect.provide(resolveReplyDelivery(options), services),
    deliverPrivately: (options) => Effect.provide(deliverPrivately(options), services),
    fileRequest: (options) => Effect.provide(fileStatusRequest(options), services),
  })),
);

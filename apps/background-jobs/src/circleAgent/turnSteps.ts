import type { CircleAgentTrigger } from "@reintersect/database/generatedClient";
import type {
  CircleAgentPoolFallbackReason,
  ConnectedToolsSearchActor,
} from "@reintersect/effect/services";
import type { LayersProvidedByMainLive } from "#layers";
import type { MemoryScheduling } from "#memory/scheduling";
import type { PageRender } from "#services/pageRender";
import type { QueuedMessageScheduling } from "#services/queuedMessageScheduling";
import type { SearchSyncScheduler } from "#services/searchSync";
import type { CircleAgentCheckBackScheduling } from "./checkBackTypes";
import type { CircleAgentContext } from "./contextTypes";
import type {
  CircleAgentModelResolution,
  CircleAgentModelRoute,
  CircleAgentPoolAccountFailedError,
} from "./loopTypes";
import type { CircleAgentOutcomeTurn } from "./turnOutcomeTypes";
import type {
  CircleAgentConnections,
  CircleAgentLoadedContext,
  CircleAgentModelRouteResolution,
  CircleAgentModelTurn,
  CircleAgentWorkspace,
  RunCircleAgentModelOptions,
} from "./turnRunTypes";
import { PrismaService } from "@reintersect/database";
import { Effect, Either, Layer, Option, Ref } from "effect";
import { ToolAudience } from "#ai/tools/audience";
import { loadIntegrationAgentTools } from "#ai/tools/integrations/index";
import { conversationStatusOffer } from "#circleAgent/conversationStatus/offer";
import { agentWritesPaused } from "#services/agentWriteGate";
import { usableTimeZone } from "./callStaging";
import { loadCircleAgentConnections } from "./connections";
import { loadCircleAgentContext } from "./context";
import { CircleAgentHandoff } from "./contextTypes";
import { runCircleAgentOutcomeLoop } from "./loop";
import { nextCircleAgentRoute, resolveCircleAgentModel } from "./model";
import { circleAgentModeTraits, offersOutcome } from "./modes";
import { namedRunAgents } from "./namedRunAgents";
import { circleNotepadTurn } from "./notepadTurn";
import {
  type CircleAgentChatOffer,
  makeOutcomeTools,
  outcomeToolNames,
  withStagedCall,
} from "./outcomeTools";
import { circleAgentInstructions, circleAgentMessage } from "./prompt";
import { makeScheduleCallTool, requestTexts } from "./scheduleCallTool";
import { steerRunOffer } from "./steerRunTool";
import { buildCircleAgentTools } from "./toolkit";
import { CircleAgentToolPlace } from "./toolkitTypes";
import { endingFromChoice } from "./turnEndings";
import { CircleAgentTurnEnding } from "./turnOutcomeTypes";
import { CircleAgentTurnSteps } from "./turnRunTypes";

export const findCircleAgentWorkspace = Effect.fn("circleAgent.findWorkspace")(function* (
  postId: string,
) {
  const db = yield* PrismaService;

  const post = yield* db.teamMessageBoardPost.findUnique({
    where: { id: postId },
    select: { team: { select: { id: true, orgId: true } } },
  });

  return Option.map(
    Option.fromNullable(post),
    ({ team }): CircleAgentWorkspace => ({ organizationId: team.orgId, circleId: team.id }),
  );
});

type ChatOfferContext = Pick<CircleAgentContext, "agentReply" | "handoff" | "checkBack">;

export const circleAgentChatOffer = (
  mode: CircleAgentTrigger,
  { agentReply, handoff, checkBack }: ChatOfferContext,
) =>
  Option.match(
    Option.filter(
      Option.fromNullable(agentReply.threadRootId),
      () => offersOutcome(circleAgentModeTraits(mode), "StartChat") && Option.isNone(checkBack),
    ),
    {
      onNone: (): CircleAgentChatOffer => "unavailable",
      onSome: () =>
        CircleAgentHandoff.$match(handoff, {
          None: (): CircleAgentChatOffer => "none",
          Ready: (): CircleAgentChatOffer => "ready",
          Moved: (): CircleAgentChatOffer => "unavailable",
        }),
    },
  );

export const runCircleAgentModel = Effect.fn("circleAgent.runModel")(function* ({
  turnId,
  mode,
  context,
  route,
  connections,
  connectionActor,
  memberSubscription,
}: RunCircleAgentModelOptions) {
  const { reader, capabilities } = context;
  const { connectedCircle } = context.toolConversation.memory;
  const traits = circleAgentModeTraits(mode);
  const timeZone = Option.getOrNull(
    Option.flatMapNullable(context.speaker, (speaker) => speaker.timeZone),
  );
  const limitReached = yield* Ref.make(false);
  const outcomeOptions = {
    mode,
    decisions: capabilities.decisions,
    handoff: circleAgentChatOffer(mode, context),
    memberSubscription,
    emoji: context.emoji,
    limitReached: Ref.get(limitReached),
    request: context.source.text,
    requestAsks: context.source.text.includes("?"),
    requestNamesAgents: namedRunAgents(context.source.text),
    citations: Option.getOrUndefined(
      Option.filter(
        Option.map(context.unprompted, ({ citations }) => citations),
        () => traits.citationRequired,
      ),
    ),
  };
  const offeredOutcomes = outcomeToolNames(outcomeOptions);
  const outcome = yield* makeOutcomeTools(outcomeOptions);
  const schedule = yield* makeScheduleCallTool({
    member: { memberId: reader.memberId, orgId: reader.orgId },
    circleId: context.conversation.circle.id,
    timeZone: usableTimeZone(Option.fromNullable(timeZone)),
    writtenTexts: requestTexts(context),
    relationships: capabilities.memoryExtras,
    connectedCircle,
  });
  const integrationTools = yield* Effect.if(traits.integrationTools, {
    onTrue: () =>
      loadIntegrationAgentTools({
        user: reader,
        mode: "unattended",
        insertHost: {
          kind: "reply",
          circleId: context.conversation.circle.id,
          conversationId: context.audience.sourcePostId,
        },
      }).pipe(Effect.provideService(ToolAudience, context.audience)),
    onFalse: () => Effect.succeed({}),
  });
  const notepad = yield* circleNotepadTurn({ turnId, mode, context });
  const steerRun = steerRunOffer({
    trigger: mode,
    liveRun: context.liveRun,
    sourceMessageId: context.source.replyId,
  });
  const conversationStatus = yield* conversationStatusOffer({ mode, context });
  const tools = yield* buildCircleAgentTools({
    turnId,
    place: CircleAgentToolPlace.Circle({
      audience: context.audience,
      mode,
      agentReply: context.agentReply,
      notepad,
      connectionActor,
      steerRun: Option.getOrUndefined(steerRun),
      conversationStatus: Option.getOrUndefined(conversationStatus),
    }),
    capabilities,
    memoryPermissions: context.toolConversation.memory,
    currentUser: reader,
    connections,
    integrationTools,
    outcomeTools: outcome.tools,
    callTools: schedule.tools,
    timeZone,
    inputModalities: route.model.inputModalities ?? [],
    onLimitReached: Ref.set(limitReached, true),
    onSlowCall: outcome.handOffSlowCall,
  });

  return yield* runCircleAgentOutcomeLoop({
    route,
    instructions: circleAgentInstructions({
      mode,
      traits,
      speaker: Option.map(context.speaker, ({ name }) => ({ name })),
      circleName: context.conversation.circle.name,
      capabilities: { ...capabilities, memory: capabilities.memory && !connectedCircle },
      connectionsAvailable: Option.isSome(connections),
      emojiCap: context.emoji.cap,
      outcomeToolNames: offeredOutcomes,
      liveRun: Option.getOrUndefined(Option.map(steerRun, ({ liveRun }) => liveRun)),
      conversationStatus: Option.isSome(conversationStatus),
    }),
    message: circleAgentMessage(context, {
      customStatuses: Option.getOrUndefined(
        Option.map(conversationStatus, ({ statuses }) => statuses),
      ),
    }),
    images: context.requestImages,
    tools,
    stopToolNames: offeredOutcomes,
    choice: Effect.zipWith(outcome.choice, schedule.staged, withStagedCall),
  });
}, Effect.scoped);

type CircleAgentTurnStepsServices =
  | LayersProvidedByMainLive
  | MemoryScheduling
  | SearchSyncScheduler
  | CircleAgentCheckBackScheduling
  | QueuedMessageScheduling
  | PageRender;

export const CircleAgentTurnStepsLive = Layer.effect(
  CircleAgentTurnSteps,
  Effect.map(Effect.context<CircleAgentTurnStepsServices>(), (services) => ({
    findWorkspace: (postId) => Effect.provide(findCircleAgentWorkspace(postId), services),
    agentsPaused: Effect.provide(agentWritesPaused, services),
    loadContext: (options) => Effect.provide(loadCircleAgentContext(options), services),
    resolveModel: (options) => Effect.provide(resolveCircleAgentModel(options), services),
    nextRoute: (options) => Effect.provide(nextCircleAgentRoute(options), services),
    loadConnections: (options) => Effect.provide(loadCircleAgentConnections(options), services),
    runModel: (options) => Effect.provide(runCircleAgentModel(options), services),
  })),
);

type ModelTurn = Pick<CircleAgentOutcomeTurn, "trigger"> & { readonly id: string };

export interface ModelLoopTurnOptions {
  readonly turn: ModelTurn;
  readonly context: CircleAgentContext;
  readonly resolution: CircleAgentModelResolution;
  readonly connections: CircleAgentConnections;
  readonly connectionActor: ConnectedToolsSearchActor;
}

export const memberSubscriptionOf = ({ primary, fallback }: CircleAgentModelResolution) =>
  primary.modelOwner === "member" || Option.isSome(fallback);

export const modelLoopTurn = Effect.fn("circleAgent.turn.modelLoop")(function* ({
  turn,
  context,
  resolution,
  connections,
  connectionActor,
}: ModelLoopTurnOptions) {
  const steps = yield* CircleAgentTurnSteps;

  const connectionsAvailable = Option.isSome(connections);
  const memberSubscription = memberSubscriptionOf(resolution);
  const poolFailed = Option.some<CircleAgentPoolFallbackReason>("pool_failed");
  const statsOn = (
    route: CircleAgentModelRoute,
    poolFallbackReason: Option.Option<CircleAgentPoolFallbackReason>,
  ) => ({ owner: route.modelOwner, poolFallbackReason });

  const attempt = (
    route: CircleAgentModelRoute,
    poolFallbackReason: Option.Option<CircleAgentPoolFallbackReason>,
  ) =>
    steps
      .runModel({
        turnId: turn.id,
        mode: turn.trigger,
        context,
        route,
        connections,
        connectionActor,
        memberSubscription,
      })
      .pipe(
        Effect.map(
          ({ loop, choice }): CircleAgentModelTurn => ({
            ending: endingFromChoice(choice, loop.exhausted),
            model: Option.some({
              provider: loop.modelProvider,
              steps: loop.steps,
              toolCalls: loop.toolCalls,
              ...statsOn(route, poolFallbackReason),
            }),
            connectionsAvailable,
          }),
        ),
        Effect.catchTags({
          CircleAgentModelFailedError: ({ reason, provider, steps: stepCount, toolCalls }) =>
            Effect.succeed<CircleAgentModelTurn>({
              ending: CircleAgentTurnEnding.ModelFailed({ reason }),
              model: Option.some({
                provider,
                steps: stepCount,
                toolCalls,
                ...statsOn(route, poolFallbackReason),
              }),
              connectionsAvailable,
            }),
          CircleAgentModelUnavailableError: ({ reason }) =>
            Effect.succeed<CircleAgentModelTurn>({
              ending: CircleAgentTurnEnding.ModelUnavailable({ reason }),
              model: Option.some({
                provider: route.modelProvider,
                steps: 0,
                toolCalls: 0,
                ...statsOn(route, poolFallbackReason),
              }),
              connectionsAvailable,
            }),
        }),
      );
  const accountFailed =
    (
      route: CircleAgentModelRoute,
      poolFallbackReason: Option.Option<CircleAgentPoolFallbackReason>,
    ) =>
    ({ provider, steps: stepCount }: CircleAgentPoolAccountFailedError) =>
      Effect.succeed<CircleAgentModelTurn>({
        ending: CircleAgentTurnEnding.ModelFailed({ reason: "model_failed" }),
        model: Option.some({
          provider,
          steps: stepCount,
          toolCalls: 0,
          ...statsOn(route, poolFallbackReason),
        }),
        connectionsAvailable,
      });

  return yield* attempt(resolution.primary, resolution.poolFallbackReason).pipe(
    Effect.catchTag("CircleAgentPoolAccountFailedError", (failed) =>
      steps
        .nextRoute({
          organizationId: context.reader.orgId,
          failedAccountId: failed.accountId,
          fallback: resolution.fallback,
        })
        .pipe(
          Effect.tap((next) =>
            Effect.annotateCurrentSpan({
              "circle_agent.turn.retry_reason": failed.reason,
              "circle_agent.turn.retried": Option.isSome(next),
            }),
          ),
          Effect.flatMap(
            Option.match({
              onNone: () =>
                accountFailed(resolution.primary, resolution.poolFallbackReason)(failed),
              onSome: (next) =>
                attempt(next, poolFailed).pipe(
                  Effect.catchTag(
                    "CircleAgentPoolAccountFailedError",
                    accountFailed(next, poolFailed),
                  ),
                ),
            }),
          ),
        ),
    ),
  );
});

interface RunModelTurnOptions {
  readonly turn: ModelTurn;
  readonly context: CircleAgentLoadedContext;
  readonly route: CircleAgentModelRouteResolution;
}

export const runModelTurn = Effect.fn("circleAgent.turn.model")(function* ({
  turn,
  context,
  route,
}: RunModelTurnOptions) {
  const steps = yield* CircleAgentTurnSteps;

  const { memberId, orgId, userId } = context.member;
  const { connectedCircle } = context.toolConversation.memory;

  return yield* Either.match(route, {
    onLeft: ({ reason }) =>
      Effect.succeed<CircleAgentModelTurn>({
        ending: CircleAgentTurnEnding.ModelUnavailable({ reason }),
        model: Option.none(),
        connectionsAvailable: false,
      }),
    onRight: (resolution) =>
      steps.loadConnections({ user: { memberId, orgId, userId }, connectedCircle }).pipe(
        Effect.flatMap((connections) =>
          modelLoopTurn({
            turn,
            context,
            resolution,
            connections,
            connectionActor: { memberId, orgId, personalConnections: !connectedCircle },
          }),
        ),
      ),
  });
});

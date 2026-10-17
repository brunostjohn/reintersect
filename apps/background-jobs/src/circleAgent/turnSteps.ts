import type { CircleAgentTrigger } from "@reintersect/database/generatedClient";
import type { LayersProvidedByMainLive } from "#layers";
import type { MemoryScheduling } from "#memory/scheduling";
import type { PageRender } from "#services/pageRender";
import type { SearchSyncScheduler } from "#services/searchSync";
import type { CircleAgentCheckBackScheduling } from "./checkBackTypes";
import type { CircleAgentModelRoute } from "./loopTypes";
import type { CircleAgentOutcomeTurn } from "./turnOutcomeTypes";
import type {
  CircleAgentLoadedContext,
  CircleAgentModelRouteResolution,
  CircleAgentModelTurn,
  CircleAgentWorkspace,
  RunCircleAgentModelOptions,
} from "./turnRunTypes";
import type { CircleAgentPlan } from "./turnState";
import { PrismaService } from "@reintersect/database";
import { Effect, Either, Layer, Match, Option, Ref } from "effect";
import { ToolAudience } from "#ai/tools/audience";
import { loadIntegrationAgentTools } from "#ai/tools/integrations/index";
import { agentWritesPaused } from "#services/agentWriteGate";
import { usableTimeZone } from "./callStaging";
import { loadCircleAgentConnections } from "./connections";
import { loadCircleAgentContext } from "./context";
import { CircleAgentHandoff } from "./contextTypes";
import { runCircleAgentOutcomeLoop } from "./loop";
import { resolveCircleAgentModel } from "./model";
import { namedRunAgents } from "./namedRunAgents";
import {
  type CircleAgentChatOffer,
  CircleAgentChoice,
  makeOutcomeTools,
  outcomeToolNames,
  withStagedCall,
} from "./outcomeTools";
import { circleAgentInstructions, circleAgentMessage } from "./prompt";
import { makeScheduleCallTool, requestTexts } from "./scheduleCallTool";
import { buildCircleAgentTools } from "./toolkit";
import { CircleAgentToolPlace } from "./toolkitTypes";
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

type ChatOfferContext = Pick<CircleAgentLoadedContext, "agentReply" | "handoff" | "checkBack">;

export const circleAgentChatOffer = (
  mode: CircleAgentTrigger,
  { agentReply, handoff, checkBack }: ChatOfferContext,
) =>
  Option.match(
    Option.filter(
      Option.fromNullable(agentReply.threadRootId),
      () => mode !== "checkBack" && Option.isNone(checkBack),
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
}: RunCircleAgentModelOptions) {
  const { member, capabilities } = context;
  const { connectedCircle } = context.toolConversation.memory;
  const limitReached = yield* Ref.make(false);
  const outcomeOptions = {
    mode,
    decisions: capabilities.decisions,
    handoff: circleAgentChatOffer(mode, context),
    emoji: context.emoji,
    limitReached: Ref.get(limitReached),
    request: context.source.text,
    requestAsks: context.source.text.includes("?"),
    requestNamesAgents: namedRunAgents(context.source.text),
  };
  const offeredOutcomes = outcomeToolNames(outcomeOptions);
  const outcome = yield* makeOutcomeTools(outcomeOptions);
  const schedule = yield* makeScheduleCallTool({
    member: { memberId: member.memberId, orgId: member.orgId },
    circleId: context.conversation.circle.id,
    timeZone: usableTimeZone(Option.fromNullable(member.timeZone)),
    writtenTexts: requestTexts(context),
    relationships: capabilities.memoryExtras,
    connectedCircle,
  });
  const currentUser = { memberId: member.memberId, orgId: member.orgId, userId: member.userId };
  const integrationTools = yield* loadIntegrationAgentTools({
    user: currentUser,
    mode: "unattended",
    insertHost: {
      kind: "reply",
      circleId: context.conversation.circle.id,
      conversationId: context.audience.sourcePostId,
    },
  }).pipe(Effect.provideService(ToolAudience, context.audience));
  const tools = yield* buildCircleAgentTools({
    turnId,
    place: CircleAgentToolPlace.Circle({
      audience: context.audience,
      mode,
      agentReply: context.agentReply,
    }),
    capabilities,
    memoryPermissions: context.toolConversation.memory,
    currentUser,
    connections,
    integrationTools,
    outcomeTools: outcome.tools,
    callTools: schedule.tools,
    timeZone: member.timeZone,
    inputModalities: route.model.inputModalities ?? [],
    onLimitReached: Ref.set(limitReached, true),
    onSlowCall: outcome.handOffSlowCall,
  });

  return yield* runCircleAgentOutcomeLoop({
    route,
    instructions: circleAgentInstructions({
      mode,
      memberName: member.name,
      circleName: context.conversation.circle.name,
      capabilities: { ...capabilities, memory: capabilities.memory && !connectedCircle },
      connectionsAvailable: Option.isSome(connections),
      emojiCap: context.emoji.cap,
      outcomeToolNames: offeredOutcomes,
    }),
    message: circleAgentMessage(context),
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
  | PageRender;

export const CircleAgentTurnStepsLive = Layer.effect(
  CircleAgentTurnSteps,
  Effect.map(Effect.context<CircleAgentTurnStepsServices>(), (services) => ({
    findWorkspace: (postId) => Effect.provide(findCircleAgentWorkspace(postId), services),
    agentsPaused: Effect.provide(agentWritesPaused, services),
    loadContext: (options) => Effect.provide(loadCircleAgentContext(options), services),
    resolveModel: (options) => Effect.provide(resolveCircleAgentModel(options), services),
    loadConnections: (options) => Effect.provide(loadCircleAgentConnections(options), services),
    runModel: (options) => Effect.provide(runCircleAgentModel(options), services),
  })),
);

type ModelTurn = CircleAgentOutcomeTurn & { readonly id: string };

interface ModelTurnOptions {
  readonly turn: ModelTurn;
  readonly context: CircleAgentLoadedContext;
}

export const endingFromChoice = (choice: Option.Option<CircleAgentChoice>, exhausted: boolean) =>
  Option.match(choice, {
    onSome: (chosen) => CircleAgentTurnEnding.Chose({ choice: chosen }),
    onNone: () => (exhausted ? CircleAgentTurnEnding.Exhausted() : CircleAgentTurnEnding.Silent()),
  });

const planForChoice = (choice: CircleAgentChoice) =>
  CircleAgentChoice.$match(choice, {
    Reply: ({ message }) => Option.some<CircleAgentPlan>({ kind: "answer", message }),
    React: ({ key }) => Option.some<CircleAgentPlan>({ kind: "react", key }),
    StartChat: ({ message, origin }) =>
      Option.some<CircleAgentPlan>({ kind: "chat", message, origin }),
    ScheduleCall: ({ message, call }) =>
      Option.some<CircleAgentPlan>({ kind: "call", message, call }),
    StartRun: ({ acknowledgement, brief, agent }) =>
      Option.some<CircleAgentPlan>({ kind: "run", acknowledgement, brief, agent }),
    StartDecision: () => Option.some<CircleAgentPlan>({ kind: "decision" }),
    StayQuiet: () => Option.none<CircleAgentPlan>(),
  });

export const planForEnding = (ending: CircleAgentTurnEnding) =>
  Match.value(ending).pipe(
    Match.tag("Chose", ({ choice }) => planForChoice(choice)),
    Match.tag("Moved", ({ chatId }) => Option.some<CircleAgentPlan>({ kind: "pointer", chatId })),
    Match.orElse(() => Option.none<CircleAgentPlan>()),
  );

const chose = (choice: CircleAgentChoice) => CircleAgentTurnEnding.Chose({ choice });

export const endingFromPlan = (plan: CircleAgentPlan) =>
  Match.value(plan).pipe(
    Match.discriminatorsExhaustive("kind")({
      answer: ({ message }) => chose(CircleAgentChoice.Reply({ message })),
      react: ({ key }) => chose(CircleAgentChoice.React({ key })),
      chat: ({ message, origin }) => chose(CircleAgentChoice.StartChat({ message, origin })),
      call: ({ message, call }) => chose(CircleAgentChoice.ScheduleCall({ message, call })),
      run: ({ acknowledgement, brief, agent }) =>
        chose(CircleAgentChoice.StartRun({ acknowledgement, brief, agent })),
      decision: () => chose(CircleAgentChoice.StartDecision()),
      pointer: ({ chatId }) => CircleAgentTurnEnding.Moved({ chatId }),
    }),
  );

export const movedEnding = ({ handoff }: CircleAgentLoadedContext) =>
  CircleAgentHandoff.$match(handoff, {
    Moved: ({ chatId }) => Option.some(CircleAgentTurnEnding.Moved({ chatId })),
    None: () => Option.none<CircleAgentTurnEnding>(),
    Ready: () => Option.none<CircleAgentTurnEnding>(),
  });

interface ModelLoopTurnOptions extends ModelTurnOptions {
  readonly route: CircleAgentModelRoute;
}

const modelLoopTurn = Effect.fn("circleAgent.turn.modelLoop")(function* ({
  turn,
  context,
  route,
}: ModelLoopTurnOptions) {
  const steps = yield* CircleAgentTurnSteps;

  const { memberId, orgId, userId } = context.member;
  const connections = yield* steps.loadConnections({
    user: { memberId, orgId, userId },
    connectedCircle: context.toolConversation.memory.connectedCircle,
  });
  const connectionsAvailable = Option.isSome(connections);

  return yield* steps
    .runModel({ turnId: turn.id, mode: turn.trigger, context, route, connections })
    .pipe(
      Effect.map(
        ({ loop, choice }): CircleAgentModelTurn => ({
          ending: endingFromChoice(choice, loop.exhausted),
          model: Option.some({
            provider: loop.modelProvider,
            steps: loop.steps,
            toolCalls: loop.toolCalls,
          }),
          connectionsAvailable,
        }),
      ),
      Effect.catchTags({
        CircleAgentModelFailedError: ({ reason, provider, steps: stepCount, toolCalls }) =>
          Effect.succeed<CircleAgentModelTurn>({
            ending: CircleAgentTurnEnding.ModelFailed({ reason }),
            model: Option.some({ provider, steps: stepCount, toolCalls }),
            connectionsAvailable,
          }),
        CircleAgentModelUnavailableError: ({ reason }) =>
          Effect.succeed<CircleAgentModelTurn>({
            ending: CircleAgentTurnEnding.ModelUnavailable({ reason }),
            model: Option.some({ provider: route.modelProvider, steps: 0, toolCalls: 0 }),
            connectionsAvailable,
          }),
      }),
    );
});

interface RunModelTurnOptions extends ModelTurnOptions {
  readonly route: CircleAgentModelRouteResolution;
}

export const runModelTurn = Effect.fn("circleAgent.turn.model")(function* ({
  turn,
  context,
  route,
}: RunModelTurnOptions) {
  return yield* Either.match(route, {
    onLeft: ({ reason }) =>
      Effect.succeed<CircleAgentModelTurn>({
        ending: CircleAgentTurnEnding.ModelUnavailable({ reason }),
        model: Option.none(),
        connectionsAvailable: false,
      }),
    onRight: (resolved) => modelLoopTurn({ turn, context, route: resolved }),
  });
});

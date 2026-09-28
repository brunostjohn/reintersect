import type { LayersProvidedByMainLive } from "#layers";
import type { MemoryScheduling } from "#memory/scheduling";
import type { SearchSyncScheduler } from "#services/searchSync";
import type { CircleAgentModelRoute } from "./loopTypes";
import type { CircleAgentOutcomeTurn } from "./turnOutcomeTypes";
import type {
  CircleAgentLoadedContext,
  CircleAgentModelRun,
  CircleAgentModelTurn,
  CircleAgentWorkspace,
  RunCircleAgentModelOptions,
} from "./turnRunTypes";
import type { CircleAgentPlan } from "./turnState";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer, Match, Option } from "effect";
import { agentWritesPaused } from "#services/agentWriteGate";
import { loadCircleAgentConnections } from "./connections";
import { loadCircleAgentContext } from "./context";
import { runCircleAgentLoop } from "./loop";
import { resolveCircleAgentModel } from "./model";
import { CircleAgentChoice, makeOutcomeTools, outcomeToolNames } from "./outcomeTools";
import { circleAgentInstructions, circleAgentMessage } from "./prompt";
import { buildCircleAgentTools } from "./toolkit";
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

export const runCircleAgentModel = Effect.fn("circleAgent.runModel")(function* ({
  turnId,
  mode,
  context,
  route,
  connections,
}: RunCircleAgentModelOptions) {
  const { member, capabilities } = context;
  const { decisions } = capabilities;
  const outcome = yield* makeOutcomeTools({ mode, decisions });
  const tools = yield* buildCircleAgentTools({
    turnId,
    mode,
    capabilities,
    audience: context.audience,
    memoryPermissions: context.toolConversation.memory,
    currentUser: { memberId: member.memberId, orgId: member.orgId, userId: member.userId },
    connections,
    outcomeTools: outcome.tools,
  });

  const loop = yield* runCircleAgentLoop({
    route,
    instructions: circleAgentInstructions({
      mode,
      memberName: member.name,
      circleName: context.conversation.circle.name,
      capabilities,
      connectionsAvailable: Option.isSome(connections),
    }),
    message: circleAgentMessage(context),
    tools,
    stopToolNames: outcomeToolNames({ mode, decisions }),
  });
  const choice = yield* outcome.choice;

  return { loop, choice } satisfies CircleAgentModelRun;
});

type CircleAgentTurnStepsServices =
  | LayersProvidedByMainLive
  | MemoryScheduling
  | SearchSyncScheduler;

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
    StartRun: ({ acknowledgement, brief }) =>
      Option.some<CircleAgentPlan>({ kind: "run", acknowledgement, brief }),
    StartDecision: () => Option.some<CircleAgentPlan>({ kind: "decision" }),
    StayQuiet: () => Option.none<CircleAgentPlan>(),
  });

export const planForEnding = (ending: CircleAgentTurnEnding) =>
  Match.value(ending).pipe(
    Match.tag("Chose", ({ choice }) => planForChoice(choice)),
    Match.orElse(() => Option.none<CircleAgentPlan>()),
  );

export const endingFromPlan = (plan: CircleAgentPlan) =>
  CircleAgentTurnEnding.Chose({
    choice: Match.value(plan).pipe(
      Match.discriminatorsExhaustive("kind")({
        answer: ({ message }): CircleAgentChoice => CircleAgentChoice.Reply({ message }),
        run: ({ acknowledgement, brief }): CircleAgentChoice =>
          CircleAgentChoice.StartRun({ acknowledgement, brief }),
        decision: (): CircleAgentChoice => CircleAgentChoice.StartDecision(),
      }),
    ),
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
  const connections = yield* steps.loadConnections({ user: { memberId, orgId, userId } });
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
        CircleAgentModelFailedError: ({ reason, provider, toolCalls }) =>
          Effect.succeed<CircleAgentModelTurn>({
            ending: CircleAgentTurnEnding.ModelFailed({ reason }),
            model: Option.some({ provider, steps: 0, toolCalls }),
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

export const runModelTurn = Effect.fn("circleAgent.turn.model")(function* ({
  turn,
  context,
}: ModelTurnOptions) {
  const steps = yield* CircleAgentTurnSteps;

  return yield* steps.resolveModel({ userId: context.member.userId }).pipe(
    Effect.flatMap((route) => modelLoopTurn({ turn, context, route })),
    Effect.catchTag("CircleAgentModelUnavailableError", ({ reason }) =>
      Effect.succeed<CircleAgentModelTurn>({
        ending: CircleAgentTurnEnding.ModelUnavailable({ reason }),
        model: Option.none(),
        connectionsAvailable: false,
      }),
    ),
  );
});

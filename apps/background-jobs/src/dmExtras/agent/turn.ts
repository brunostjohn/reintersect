import type { CircleAgentModelRouteResolution } from "#circleAgent/turnRunTypes";
import type { DmPair } from "#dmExtras/types";
import type { DmPlanTurn } from "./carryOut.ts";
import type { DmAgentContext } from "./context.ts";
import type { DmAgentPlan } from "./plan.ts";
import type { DmAgentAnswer, DmAgentOutcome } from "./reply.ts";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { CIRCLE_CHAT_FLAG } from "@reintersect/effect/schema/circleChat";
import { documentNode, paragraphNode, textNode } from "@reintersect/tiptap/isomorphic";
import { Cause, Clock, Duration, Effect, Either, Match, Option } from "effect";
import {
  noModelReply,
  PAUSED_REPLY,
  POOL_UNAVAILABLE_REPLY,
  staleModelReply,
} from "#circleAgent/copy";
import { resolveCircleAgentModel, routeAcceptsImages } from "#circleAgent/model";
import { hasRecordedChange } from "#circleAgent/turnReport";
import { withDirectAgentTyping } from "#circleAgent/typing";
import { pairFromMembers } from "#dmExtras/pair";
import { bindDirectMessageReferences } from "#dmExtras/references";
import { evaluateOrganizationFlag } from "#memory/flag";
import { agentWritesPaused } from "#services/agentWriteGate";
import { listDmActions } from "./actions.ts";
import { recordDmAgentTurnAnalytics } from "./analytics.ts";
import { askDmAgent } from "./ask.ts";
import { carryOutDmPlan, unplannedDmReply } from "./carryOut.ts";
import { loadDmAgentContext } from "./context.ts";
import { persistDmPlan, planDmTurn, storedDmPlan } from "./plan.ts";
import { postDmAgentReply } from "./post.ts";
import { dmAgentAnswer, textReply } from "./reply.ts";

type DmAgentModelRun = Effect.Effect.Success<ReturnType<typeof askDmAgent>>;

interface DmAgentTurnResult {
  readonly answer: DmAgentAnswer;
  readonly run: Option.Option<DmAgentModelRun>;
}

const withoutModel = (settled: DmAgentAnswer): DmAgentTurnResult => ({
  answer: settled,
  run: Option.none(),
});

const sourceKeyOf = (messageId: string) => `dm-agent:${messageId}`;

const ASKED_REFERENCES_TIMEOUT = Duration.seconds(8);

const bindAskedReferences = (messageId: string) =>
  bindDirectMessageReferences(messageId).pipe(
    Effect.timeout(ASKED_REFERENCES_TIMEOUT),
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Couldn't record the references in a DM that asked Reintersect", {
        cause: Cause.pretty(cause),
      }),
    ),
    Effect.asVoid,
  );

interface ClaimedDmTurn extends DmPlanTurn {
  readonly resumed: boolean;
  readonly plan: Option.Option<DmAgentPlan>;
  readonly comeBack: Option.Option<string>;
}

interface AnswerOptions {
  readonly turn: ClaimedDmTurn;
  readonly context: DmAgentContext;
  readonly route: CircleAgentModelRouteResolution;
}

const answerFresh = Effect.fn("dmExtras.agent.answer")(function* ({
  turn,
  context,
  route,
}: AnswerOptions) {
  if (Either.isLeft(route)) {
    const member = { id: context.mentioner.memberId, name: context.mentioner.name };
    const reply = Match.value(route.left.reason).pipe(
      Match.when("none", () => noModelReply(member)),
      Match.when("stale", () => staleModelReply(member)),
      Match.when("pool_unavailable", () => [textNode(POOL_UNAVAILABLE_REPLY)]),
      Match.exhaustive,
    );

    return withoutModel(
      dmAgentAnswer("no_model", Option.some(documentNode([paragraphNode(reply)]))),
    );
  }

  yield* bindAskedReferences(turn.sourceMessageId);

  const run = yield* askDmAgent({
    turnId: turn.id,
    sourceMessageId: turn.sourceMessageId,
    context,
    route: route.right.primary,
    comeBack: turn.comeBack,
  }).pipe(
    Effect.map(Option.some),
    Effect.catchAllCause((cause) =>
      Effect.logWarning("A DM agent turn failed", { cause: Cause.pretty(cause) }).pipe(
        Effect.as(Option.none<DmAgentModelRun>()),
      ),
    ),
  );
  const actions = yield* listDmActions(turn.id);
  const plan = Option.flatMap(run, ({ choice }) =>
    planDmTurn({ choice, changed: hasRecordedChange(actions), request: context.request }),
  );

  yield* Effect.transposeMapOption(plan, (chosen) =>
    persistDmPlan({ turnId: turn.id, plan: chosen }),
  );

  const settled = yield* Option.match(plan, {
    onNone: () => unplannedDmReply({ context, actions }),
    onSome: (chosen) => carryOutDmPlan({ plan: chosen, turn, context, actions }),
  });

  return { answer: settled, run } satisfies DmAgentTurnResult;
});

const resume = Effect.fn("dmExtras.agent.resume")(function* ({
  turn,
  context,
}: Pick<AnswerOptions, "turn" | "context">) {
  const actions = yield* listDmActions(turn.id);

  return yield* Option.match(turn.plan, {
    onNone: () => unplannedDmReply({ context, actions }),
    onSome: (plan) => carryOutDmPlan({ plan, turn, context, actions }),
  });
});

interface SettleTurnOptions {
  readonly pair: DmPair;
  readonly turn: ClaimedDmTurn;
  readonly mentioner: { readonly memberId: string; readonly userId: string };
  readonly partnerId: string;
  readonly asOf: Date;
}

const produceAnswer = Effect.fn("dmExtras.agent.produce")(function* ({
  pair,
  turn,
  mentioner,
  asOf,
}: SettleTurnOptions) {
  const paused = yield* agentWritesPaused;

  if (paused && !turn.resumed) {
    return withoutModel(dmAgentAnswer("paused", Option.some(textReply(PAUSED_REPLY))));
  }

  const route = yield* resolveCircleAgentModel({
    organizationId: pair.organizationId,
    requester: Option.some({ memberId: mentioner.memberId, userId: mentioner.userId }),
    pool: "skip",
  }).pipe(
    Effect.map((resolved): CircleAgentModelRouteResolution => Either.right(resolved)),
    Effect.catchTag("CircleAgentModelUnavailableError", (error) =>
      Effect.succeed<CircleAgentModelRouteResolution>(Either.left(error)),
    ),
  );
  const context = yield* loadDmAgentContext({
    pair,
    sourceMessageId: turn.sourceMessageId,
    mentionerId: mentioner.memberId,
    agentMessageId: turn.agentMessageId,
    acceptsImages:
      !turn.resumed &&
      Option.exists(Either.getRight(route), ({ primary }) => routeAcceptsImages(primary)),
    asOf,
  });

  yield* Effect.annotateCurrentSpan({
    "dm_agent.turn_id": turn.id,
    "dm_agent.resumed": turn.resumed,
    "dm_agent.replayed_plan": turn.resumed && Option.isSome(turn.plan),
    "dm_agent.context_loaded": Option.isSome(context),
  });

  return yield* Option.match(context, {
    onNone: () => Effect.succeed(withoutModel(dmAgentAnswer("skipped", Option.none()))),
    onSome: (loaded) =>
      turn.resumed
        ? Effect.map(resume({ turn, context: loaded }), withoutModel)
        : answerFresh({ turn, context: loaded, route }),
  });
});

const settleTurn = Effect.fn("dmExtras.agent.settle")(function* (options: SettleTurnOptions) {
  const result = yield* produceAnswer(options);

  yield* Effect.transposeMapOption(result.answer.content, (body) =>
    postDmAgentReply({
      pair: options.pair,
      turn: options.turn,
      mentioner: options.mentioner,
      partnerId: options.partnerId,
      sourceMessageId: options.turn.sourceMessageId,
      content: body,
    }),
  );

  return result;
});

interface DmAgentTurnTrigger {
  readonly sourceKey: string;
  readonly messageId: string;
  readonly comeBack: Option.Option<string>;
}

export const runTriggeredDmAgentTurn = Effect.fn("dmExtras.agent.turn")(function* ({
  sourceKey,
  messageId,
  comeBack,
}: DmAgentTurnTrigger) {
  const db = yield* PrismaService;

  const nowMs = yield* Clock.currentTimeMillis;
  const message = yield* db.memberChatMessage.findUnique({
    where: { id: messageId },
    select: {
      id: true,
      kind: true,
      fromMemberId: true,
      toMemberId: true,
      fromMember: { select: { organizationId: true, userId: true } },
    },
  });

  if (
    message === null ||
    message.kind !== "message" ||
    message.fromMemberId === message.toMemberId
  ) {
    return "skipped" satisfies DmAgentOutcome;
  }

  const { organizationId, userId } = message.fromMember;
  const enabled = yield* evaluateOrganizationFlag({ flag: CIRCLE_CHAT_FLAG, organizationId });

  if (!enabled) return "skipped" satisfies DmAgentOutcome;

  const turn = yield* db.dmAgentTurn.upsert({
    where: { sourceKey },
    create: {
      sourceKey,
      organizationId,
      sourceMessageId: messageId,
      fromMemberId: message.fromMemberId,
      toMemberId: message.toMemberId,
      agentMessageId: createId(),
      runConversationId: createId(),
      status: "pending",
      attempts: 1,
    },
    update: { attempts: { increment: 1 } },
  });

  if (turn.status === "completed") return "skipped" satisfies DmAgentOutcome;

  const pair = pairFromMembers(message.fromMemberId, message.toMemberId, organizationId);
  const resumed = turn.status === "acting";
  const { answer: settled, run } = yield* settleTurn({
    pair,
    turn: {
      id: turn.id,
      agentMessageId: turn.agentMessageId,
      runConversationId: turn.runConversationId,
      sourceMessageId: messageId,
      resumed,
      plan: storedDmPlan(turn.plan),
      comeBack,
    },
    mentioner: { memberId: message.fromMemberId, userId },
    partnerId: message.toMemberId,
    asOf: new Date(nowMs),
  }).pipe(
    withDirectAgentTyping({
      memberIds: [pair.memberAId, pair.memberBId],
      orgId: organizationId,
      turnId: turn.id,
    }),
  );

  yield* db.dmAgentTurn.update({
    where: { id: turn.id },
    data: { status: "completed", outcome: settled.outcome, completedAt: new Date(nowMs) },
  });
  yield* recordDmAgentTurnAnalytics({
    turnId: turn.id,
    organizationId,
    memberId: message.fromMemberId,
    outcome: settled.outcome,
    content: settled.content,
    model: Option.map(run, ({ loop }) => ({
      provider: loop.modelProvider,
      steps: loop.steps,
      toolCalls: loop.toolCalls,
    })),
    connectionsAvailable: Option.exists(run, ({ connectionsAvailable }) => connectionsAvailable),
    resumedAfterWrite: resumed,
    startedAt: nowMs,
  });

  return settled.outcome;
});

export const runDmAgentTurn = (messageId: string) =>
  runTriggeredDmAgentTurn({
    sourceKey: sourceKeyOf(messageId),
    messageId,
    comeBack: Option.none(),
  });

export const failTriggeredDmAgentTurn = Effect.fn("dmExtras.agent.fail")(function* (
  sourceKey: string,
) {
  const db = yield* PrismaService;

  const nowMs = yield* Clock.currentTimeMillis;
  const turn = yield* db.dmAgentTurn
    .findUnique({
      where: { sourceKey },
      select: { id: true, status: true, organizationId: true, fromMemberId: true, createdAt: true },
    })
    .pipe(
      Effect.map((row) =>
        Option.filter(Option.fromNullable(row), (found) => found.status !== "completed"),
      ),
    );

  if (Option.isNone(turn)) return;

  const { id, status, organizationId, fromMemberId, createdAt } = turn.value;

  const { count } = yield* db.dmAgentTurn.updateMany({
    where: { id, status: { not: "completed" } },
    data: { status: "completed", outcome: "failed", completedAt: new Date(nowMs) },
  });

  if (count === 0) return;

  yield* recordDmAgentTurnAnalytics({
    turnId: id,
    organizationId,
    memberId: fromMemberId,
    outcome: "failed",
    content: Option.none(),
    model: Option.none(),
    connectionsAvailable: false,
    resumedAfterWrite: status === "acting",
    startedAt: createdAt.getTime(),
  });
});

export const failDmAgentTurn = (messageId: string) =>
  failTriggeredDmAgentTurn(sourceKeyOf(messageId));

import type {
  CircleAgentActionEffect,
  CircleAgentActionKind,
} from "@reintersect/database/generatedClient";
import type { AgentActionStore } from "#circleAgent/ledgerTypes";
import type { CircleAgentFinishedActionStatus } from "#circleAgent/turnTypes";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Effect, Option, Schema } from "effect";
import { CircleAgentFailureCategory, CommittedStartedActionId } from "#circleAgent/turnTypes";

export const markDmTurnActing = Effect.fn("dmExtras.agent.markActing")(function* (turnId: string) {
  const db = yield* PrismaService;

  const { count } = yield* db.dmAgentTurn.updateMany({
    where: { id: turnId, status: "pending" },
    data: { status: "acting" },
  });

  return count === 1;
});

interface RecordDmActionStartedOptions {
  readonly turnId: string;
  readonly kind: CircleAgentActionKind;
  readonly effect: CircleAgentActionEffect;
  readonly toolkit: string | null;
  readonly toolName: string;
}

const recordDmActionStarted = Effect.fn("dmExtras.agent.recordActionStarted")(function* (
  options: RecordDmActionStartedOptions,
) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;

  const action = yield* db.$transaction(
    Effect.gen(function* () {
      const created = yield* db.dmAgentAction.create({
        data: { ...options, status: "started", createdAt: new Date(now) },
        select: { id: true },
      });

      yield* Effect.when(markDmTurnActing(options.turnId), () => options.effect === "write");

      return created;
    }),
  );

  yield* Effect.annotateCurrentSpan({
    "dm_agent.turn_id": options.turnId,
    "dm_agent.action_id": action.id,
    "dm_agent.action_effect": options.effect,
  });

  return CommittedStartedActionId(action.id);
});

interface RecordDmActionFinishedOptions {
  readonly actionId: CommittedStartedActionId;
  readonly status: CircleAgentFinishedActionStatus;
  readonly targetUrl: Option.Option<string>;
  readonly targetRef: Option.Option<string>;
  readonly failureCategory: Option.Option<CircleAgentFailureCategory>;
}

const recordDmActionFinished = Effect.fn("dmExtras.agent.recordActionFinished")(function* (
  options: RecordDmActionFinishedOptions,
) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;

  const { count } = yield* db.dmAgentAction.updateMany({
    where: { id: options.actionId, status: "started" },
    data: {
      status: options.status,
      targetUrl: Option.getOrNull(options.targetUrl),
      targetRef: Option.getOrNull(options.targetRef),
      failureCategory: Option.getOrNull(options.failureCategory),
      completedAt: new Date(now),
    },
  });

  return count === 1;
});

export const listDmActions = Effect.fn("dmExtras.agent.listActions")(function* (turnId: string) {
  const db = yield* PrismaService;

  const rows = yield* db.dmAgentAction.findMany({
    where: { turnId },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });

  return Array.map(rows, (row) => ({
    id: row.id,
    kind: row.kind,
    effect: row.effect,
    toolkit: Option.fromNullable(row.toolkit),
    toolName: row.toolName,
    status: row.status,
    targetUrl: Option.fromNullable(row.targetUrl),
    targetRef: Option.fromNullable(row.targetRef),
    failureCategory: Option.fromNullable(row.failureCategory).pipe(
      Option.flatMap(Schema.decodeUnknownOption(CircleAgentFailureCategory)),
    ),
    createdAt: row.createdAt,
    completedAt: Option.fromNullable(row.completedAt),
  }));
});

export const DM_AGENT_ACTION_STORE: AgentActionStore = {
  listActions: listDmActions,
  recordActionStarted: recordDmActionStarted,
  recordActionFinished: recordDmActionFinished,
};

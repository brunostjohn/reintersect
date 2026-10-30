import type { People } from "@reintersect/chat-structuring/contract";
import type { StructuringMessage } from "#circleChat/types";
import type { PromiseCursor } from "#dmExtras/structure";
import type { StructureTiming } from "#dmExtras/types";
import type { HistoryClock } from "./historySettlement.ts";
import type { PromiseTarget } from "./prompt.ts";
import { actOver } from "@reintersect/chat-structuring/status";
import { PrismaService } from "@reintersect/database";
import { Array, Cause, Effect, Either, HashSet, Option, Record } from "effect";
import { structuringSettings } from "#circleChat/config";
import { loadPeople, referencedPeople } from "#circleChat/load/people";
import { openCircle } from "#circleChat/place/circle";
import { loadPromiseActs } from "#circleChat/promiseActs";
import { PROMISE_CHANGE_GATE, PROMISE_MIN_CONFIDENCE } from "#dmExtras/constants";
import { promiseChunks, scopedPromiseTargets } from "#dmExtras/structure";
import { UNSCOPED_DM_TASK } from "#dmExtras/taskLog";
import { applyPromiseChanges } from "./changes.ts";
import { loadCircleLookback } from "./circleLookback.ts";
import { extractLoggedPromises } from "./extract.ts";
import { gatePromiseLines } from "./gate.ts";
import { writePromiseGateLog } from "./gateLog.ts";
import { keepHistoryPromises, saidAtOf } from "./historySettlement.ts";
import { aliasIdsOf, loadOpenPromises } from "./open.ts";
import { settlePromiseTask } from "./taskOutcome.ts";
import { counterpartsWithout, promiseSourceKey, writePromises } from "./write.ts";

export const timeZonesOf = Effect.fn("dmExtras.promises.circleTimeZones")(function* (
  memberIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  const members = yield* db.member.findMany({
    where: { id: { in: Array.dedupe(memberIds) } },
    select: { id: true, timeZone: true },
  });

  return Record.fromEntries(
    Array.filterMap(members, ({ id, timeZone }) =>
      Option.map(Option.fromNullable(timeZone), (zone) => [id, zone] as const),
    ),
  );
});

interface CircleScope {
  readonly teamId: string;
  readonly organizationId: string;
  readonly memberIds: HashSet.HashSet<string>;
  readonly people: People;
  readonly timeZones: Readonly<Record<string, string>>;
  readonly conversationOf: Readonly<Record<string, string | null>>;
  readonly nowMs: number;
  readonly history: Option.Option<HistoryClock>;
}

const openCirclePromises = ({ teamId, memberIds }: Pick<CircleScope, "teamId" | "memberIds">) => {
  const speakers = Array.fromIterable(memberIds);

  return loadOpenPromises({
    where: {
      teamId,
      OR: [
        { ownerMemberId: { in: speakers } },
        { counterparts: { some: { memberId: { in: speakers } } } },
      ],
    },
    byConversation: true,
    lineTimes: {},
  });
};

interface CircleChunkOptions {
  readonly scope: CircleScope;
  readonly chunk: ReadonlyArray<PromiseTarget>;
  readonly requestKey: string;
}

const extractCircleChunk = Effect.fn("dmExtras.promises.circleChunk")(function* ({
  scope,
  chunk,
  requestKey,
}: CircleChunkOptions) {
  const { teamId, organizationId, memberIds, people, timeZones, conversationOf, nowMs, history } =
    scope;
  const { open, stored } = yield* openCirclePromises(scope);
  const { targets, openPromises } = scopedPromiseTargets({ targets: chunk, open, conversationOf });
  const extracted = yield* extractLoggedPromises({
    input: {
      source: "circleChat",
      at: new Date(nowMs).toISOString(),
      people,
      timeZones,
      targets,
      openPromises,
    },
    organizationId,
    requestKey,
    privacy:
      Array.isNonEmptyReadonlyArray(openPromises) ||
      Array.some(chunk, ({ message, context }) =>
        Array.some([message, ...context], ({ source }) => source !== "native"),
      ),
    scope: { ...UNSCOPED_DM_TASK, teamId, aliases: aliasIdsOf(openPromises, stored) },
  }).pipe(
    Effect.map(Option.some),
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Circle chat promise extraction failed", {
        teamId,
        cause: Cause.pretty(cause),
      }).pipe(Effect.as(Option.none())),
    ),
  );

  if (Option.isNone(extracted)) return 0;

  const { logId, answer, settlement } = extracted.value;
  const kept = Option.match(history, {
    onNone: () => settlement,
    onSome: (clock) => keepHistoryPromises({ settlement, clock }),
  });
  const created = yield* writePromises(
    Array.map(kept.promises, (promise) => ({
      organizationId,
      ownerMemberId: promise.ownerId,
      counterpartMemberIds: counterpartsWithout(
        promise.ownerId,
        Array.filter(
          promise.counterpartIds,
          (id) => HashSet.has(memberIds, id) || Record.has(people, id),
        ),
      ),
      text: promise.text,
      dueAt: promise.dueAt,
      source: "circleChat" as const,
      sourceKey: promiseSourceKey("circleChat", promise.messageId, promise.ordinal),
      dmMessageId: null,
      chatMessageId: promise.messageId,
      callId: null,
      teamId,
      postId: Option.getOrNull(
        Option.flatMap(Record.get(conversationOf, promise.messageId), Option.fromNullable),
      ),
      pairMemberAId: null,
      pairMemberBId: null,
      confidence: promise.confidence,
      probable: false,
      taskLogId: logId,
      createdAt: Option.getOrUndefined(
        Option.flatMap(history, (clock) => saidAtOf(clock, promise.messageId)),
      ),
      fromHistory: Option.isSome(history),
    })),
  );
  const changes = yield* applyPromiseChanges({
    source: "circleChat",
    stored,
    settlement: kept,
    postOf: conversationOf,
    taskLogId: logId,
    fromHistory: Option.isSome(history),
  });

  yield* settlePromiseTask({
    logId,
    answer,
    settlement,
    created,
    changes,
    minConfidence: PROMISE_MIN_CONFIDENCE,
  });

  return created.length;
});

export interface CircleBatchOptions {
  readonly teamId: string;
  readonly rows: ReadonlyArray<StructuringMessage>;
  readonly cursor: PromiseCursor;
  readonly requestKey: string;
  readonly nowMs: number;
  readonly timing: StructureTiming;
}

export const extractCircleBatch = Effect.fn("dmExtras.promises.circleBatch")(function* ({
  teamId,
  rows,
  cursor,
  requestKey,
  nowMs,
  timing,
}: CircleBatchOptions) {
  const settings = yield* structuringSettings;

  const opened = yield* openCircle(teamId, { work: "local" });

  if (Either.isLeft(opened)) return 0;

  const usable = ({ message, member }: StructuringMessage) =>
    HashSet.has(settings.sources, message.source) && Option.isSome(member);
  const allowed = Array.filter(rows, usable);

  if (!Array.isNonEmptyReadonlyArray(allowed)) return 0;

  const lookback = yield* loadCircleLookback({
    teamId,
    postIds: Array.map(allowed, ({ postId }) => postId),
    through: cursor,
  });
  const read = [...Array.filter(lookback, usable), ...allowed];
  const newIds = HashSet.fromIterable(Array.map(allowed, ({ message }) => message.id));
  const memberIds = HashSet.fromIterable(
    Array.filterMap(allowed, ({ member }) => Option.map(member, ({ memberId }) => memberId)),
  );
  const messages = Array.map(read, ({ message }) => message);
  const conversationOf = Record.fromEntries(
    Array.map(read, ({ message, postId }) => [message.id, postId] as const),
  );
  const { organizationId } = opened.right;
  const privacy = Array.some(messages, ({ source }) => source !== "native");
  const { open } = yield* openCirclePromises({ teamId, memberIds });
  const [people, timeZones, structured] = yield* Effect.all(
    [
      loadPeople({
        rows: read,
        ids: [
          ...referencedPeople({ messages, cards: [] }),
          ...Array.flatMap(open, ({ ownerId, counterpartIds }) => [ownerId, ...counterpartIds]),
        ],
      }),
      timeZonesOf([
        ...Array.map(messages, ({ authorId }) => authorId),
        ...Array.map(open, ({ ownerId }) => ownerId),
      ]),
      loadPromiseActs(Array.map(allowed, ({ message }) => message.id)),
    ],
    { concurrency: 3 },
  );
  const gated = yield* gatePromiseLines({
    source: "circleChat",
    acted: actOver(messages),
    isNew: ({ id }) => HashSet.has(newIds, id),
    structured,
    open,
    people,
    timeZones,
  });

  yield* writePromiseGateLog({
    scope: {
      organizationId,
      source: "circleChat",
      requestKey: `${requestKey}-${teamId}-gate`,
      privacy,
      pairMemberAId: null,
      pairMemberBId: null,
      teamId,
    },
    decisions: gated.decisions,
  }).pipe(
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Couldn't log circle chat promise gate decisions", {
        teamId,
        cause: Cause.pretty(cause),
      }),
    ),
  );

  const chunks = promiseChunks({
    acted: gated.acted,
    cursor: Option.some(cursor),
    open,
    conversationOf,
    changeGate: PROMISE_CHANGE_GATE,
  });

  if (!Array.isNonEmptyReadonlyArray(Array.flatten(chunks))) return 0;

  const scope: CircleScope = {
    teamId,
    organizationId,
    memberIds,
    people,
    timeZones,
    conversationOf,
    nowMs,
    history: Option.liftPredicate(
      {
        saidAtMs: Record.fromEntries(
          Array.map(messages, ({ id, createdAt }) => [id, Date.parse(createdAt)] as const),
        ),
        nowMs,
      },
      () => timing === "history",
    ),
  };
  const counts = yield* Effect.forEach(chunks, (chunk, index) =>
    extractCircleChunk({ scope, chunk, requestKey: `${requestKey}-${teamId}-${index}` }),
  );

  return Array.reduce(counts, 0, (sum, count) => sum + count);
});

import type { ChatMessage, People } from "@reintersect/chat-structuring/contract";
import type { ActedMessage } from "@reintersect/chat-structuring/status";
import type { DmWindowRow } from "#dmExtras/load";
import type { DmPair, DmPairStateSnapshot } from "#dmExtras/types";
import type { PromiseGateDecision } from "./gate.ts";
import type { HistoryClock } from "./historySettlement.ts";
import type { PromiseTarget } from "./prompt.ts";
import { Array, Cause, Effect, HashSet, Option, Record } from "effect";
import { writePromiseCursor } from "#dmExtras/apply";
import { PROMISE_CHANGE_GATE, PROMISE_MIN_CONFIDENCE } from "#dmExtras/constants";
import { dmChatMessage, isImportedRow } from "#dmExtras/load";
import {
  actOverDm,
  partnerOf,
  promiseChunks,
  promiseTargets,
  scopedPromiseTargets,
} from "#dmExtras/structure";
import { UNSCOPED_DM_TASK } from "#dmExtras/taskLog";
import { applyPromiseChanges } from "./changes.ts";
import { extractLoggedPromises } from "./extract.ts";
import { gatePromiseLines, newSinceCursor } from "./gate.ts";
import { writePromiseGateLog } from "./gateLog.ts";
import { keepHistoryPromises, saidAtOf } from "./historySettlement.ts";
import { aliasIdsOf, loadOpenPromises } from "./open.ts";
import { settlePromiseTask } from "./taskOutcome.ts";
import { promiseSourceKey, writePromises } from "./write.ts";

interface DmPromiseScope {
  readonly pair: DmPair;
  readonly people: People;
  readonly timeZones: Readonly<Record<string, string>>;
  readonly state: DmPairStateSnapshot;
  readonly requestKey: string;
  readonly nowMs: number;
}

const loadPairPromises = (pair: DmPair) =>
  loadOpenPromises({
    where: { pairMemberAId: pair.memberAId, pairMemberBId: pair.memberBId },
    byConversation: false,
    lineTimes: {},
  });

interface GateLogOptions {
  readonly pair: DmPair;
  readonly requestKey: string;
  readonly decisions: ReadonlyArray<PromiseGateDecision>;
}

const logGate = ({ pair, requestKey, decisions }: GateLogOptions) =>
  writePromiseGateLog({
    scope: {
      organizationId: pair.organizationId,
      source: "dm",
      requestKey: `${requestKey}-promise-gate`,
      privacy: true,
      pairMemberAId: pair.memberAId,
      pairMemberBId: pair.memberBId,
      teamId: null,
    },
    decisions,
  }).pipe(
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Couldn't log DM promise gate decisions", {
        pairKey: pair.pairKey,
        cause: Cause.pretty(cause),
      }),
    ),
  );

interface DmChunkOptions {
  readonly scope: DmPromiseScope;
  readonly chunk: ReadonlyArray<PromiseTarget>;
  readonly requestKey: string;
  readonly history: Option.Option<HistoryClock>;
}

const extractDmChunk = Effect.fn("dmExtras.promises.dmChunk")(function* ({
  scope,
  chunk,
  requestKey,
  history,
}: DmChunkOptions) {
  const { pair, people, timeZones, state, nowMs } = scope;
  const { open, stored } = yield* loadPairPromises(pair);
  const { targets, openPromises } = scopedPromiseTargets({
    targets: chunk,
    open,
    conversationOf: {},
  });
  const extracted = yield* extractLoggedPromises({
    input: {
      source: "dm",
      at: new Date(nowMs).toISOString(),
      people,
      timeZones,
      targets,
      openPromises,
    },
    organizationId: pair.organizationId,
    requestKey,
    privacy: true,
    scope: {
      ...UNSCOPED_DM_TASK,
      pairMemberAId: pair.memberAId,
      pairMemberBId: pair.memberBId,
      pairStateRevision: state.revision,
      aliases: aliasIdsOf(openPromises, stored),
    },
  }).pipe(
    Effect.map(Option.some),
    Effect.catchAllCause((cause) =>
      Effect.logWarning("DM promise extraction failed; a later window retries it", {
        pairKey: pair.pairKey,
        cause: Cause.pretty(cause),
      }).pipe(Effect.as(Option.none())),
    ),
  );

  if (Option.isNone(extracted)) return Option.none<number>();

  const { logId, answer, settlement } = extracted.value;
  const kept = Option.match(history, {
    onNone: () => settlement,
    onSome: (clock) => keepHistoryPromises({ settlement, clock }),
  });
  const created = yield* writePromises(
    Array.map(kept.promises, (promise) => ({
      organizationId: pair.organizationId,
      ownerMemberId: promise.ownerId,
      counterpartMemberIds: [partnerOf(pair, promise.ownerId)],
      text: promise.text,
      dueAt: promise.dueAt,
      source: "dm" as const,
      sourceKey: promiseSourceKey("dm", promise.messageId, promise.ordinal),
      dmMessageId: promise.messageId,
      chatMessageId: null,
      callId: null,
      teamId: null,
      postId: null,
      pairMemberAId: pair.memberAId,
      pairMemberBId: pair.memberBId,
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
    source: "dm",
    stored,
    settlement: kept,
    postOf: {},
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

  return Option.some(created.length);
});

const idsWhere = (rows: ReadonlyArray<DmWindowRow>, keep: (row: DmWindowRow) => boolean) =>
  HashSet.fromIterable(
    Array.filterMap(rows, (row) => Option.liftPredicate(row.id, () => keep(row))),
  );

export interface ExtractDmPromisesOptions extends DmPromiseScope {
  readonly rows: Array.NonEmptyReadonlyArray<DmWindowRow>;
  readonly acted: ReadonlyArray<ActedMessage>;
}

export const extractDmPromises = Effect.fn("dmExtras.promises.dm")(function* ({
  rows,
  acted,
  ...scope
}: ExtractDmPromisesOptions) {
  const { pair, people, timeZones, state, requestKey } = scope;
  const cursor = Option.zipWith(state.promisesThroughAt, state.promisesThroughId, (at, id) => ({
    at,
    id,
  }));
  const imported = idsWhere(rows, isImportedRow);
  const live = (message: ChatMessage) => !HashSet.has(imported, message.id);
  const { open } = yield* loadPairPromises(pair);
  const gated = yield* gatePromiseLines({
    source: "dm",
    acted,
    isNew: (message) => newSinceCursor(cursor)(message) && live(message),
    structured: [],
    open,
    people,
    timeZones,
  });

  yield* logGate({ pair, requestKey, decisions: gated.decisions });

  const targets = promiseTargets({
    acted: gated.acted,
    cursor,
    within: live,
    changeGate: PROMISE_CHANGE_GATE,
    open,
    conversationOf: {},
  });
  const newest = Array.lastNonEmpty(rows);

  if (!Array.isNonEmptyReadonlyArray(targets)) {
    return yield* writePromiseCursor({ pair, through: newest });
  }

  const extracted = yield* extractDmChunk({
    scope,
    chunk: targets,
    requestKey: `${requestKey}-promise`,
    history: Option.none(),
  });

  if (Option.isNone(extracted)) return;

  yield* writePromiseCursor({ pair, through: newest });
});

export interface ExtractDmHistoryPromisesOptions extends DmPromiseScope {
  readonly rows: ReadonlyArray<DmWindowRow>;
  readonly since: Date;
}

export const extractDmHistoryPromises = Effect.fn("dmExtras.promises.dmHistory")(function* ({
  rows,
  since,
  ...scope
}: ExtractDmHistoryPromisesOptions) {
  const { pair, people, timeZones, requestKey, nowMs } = scope;
  const lines = idsWhere(rows, (row) => isImportedRow(row) && row.createdAt >= since);
  const inHistory = (message: ChatMessage) => HashSet.has(lines, message.id);

  if (HashSet.size(lines) === 0) return 0;

  const acted = actOverDm(
    Array.map(rows, (row) => dmChatMessage(row, pair)),
    pair,
  );
  const { open } = yield* loadPairPromises(pair);
  const gated = yield* gatePromiseLines({
    source: "dm",
    acted,
    isNew: inHistory,
    structured: [],
    open,
    people,
    timeZones,
  });

  yield* logGate({ pair, requestKey, decisions: gated.decisions });

  const chunks = promiseChunks({
    acted: gated.acted,
    cursor: Option.none(),
    within: inHistory,
    changeGate: PROMISE_CHANGE_GATE,
    open,
    conversationOf: {},
  });
  const clock = {
    saidAtMs: Record.fromEntries(
      Array.map(rows, ({ id, createdAt }) => [id, createdAt.getTime()] as const),
    ),
    nowMs,
  };
  const counts = yield* Effect.forEach(chunks, (chunk, index) =>
    extractDmChunk({
      scope,
      chunk,
      requestKey: `${requestKey}-promise-${index}`,
      history: Option.some(clock),
    }),
  );

  return Array.reduce(Array.getSomes(counts), 0, (sum, count) => sum + count);
});

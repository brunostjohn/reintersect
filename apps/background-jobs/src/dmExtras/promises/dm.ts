import type { People } from "@reintersect/chat-structuring/contract";
import type { ActedMessage } from "@reintersect/chat-structuring/status";
import type { DmMessageRow } from "#dmExtras/load";
import type { DmPair, DmPairStateSnapshot } from "#dmExtras/types";
import { Array, Cause, Effect, Option } from "effect";
import { writePromiseCursor } from "#dmExtras/apply";
import { PROMISE_CHANGE_GATE, PROMISE_MIN_CONFIDENCE } from "#dmExtras/constants";
import { partnerOf, promiseTargets, scopedPromiseTargets } from "#dmExtras/structure";
import { UNSCOPED_DM_TASK } from "#dmExtras/taskLog";
import { applyPromiseChanges } from "./changes.ts";
import { extractLoggedPromises } from "./extract.ts";
import { gatePromiseLines, newSinceCursor } from "./gate.ts";
import { writePromiseGateLog } from "./gateLog.ts";
import { aliasIdsOf, loadOpenPromises } from "./open.ts";
import { settlePromiseTask } from "./taskOutcome.ts";
import { promiseSourceKey, writePromises } from "./write.ts";

export interface ExtractDmPromisesOptions {
  readonly pair: DmPair;
  readonly rows: Array.NonEmptyReadonlyArray<DmMessageRow>;
  readonly acted: ReadonlyArray<ActedMessage>;
  readonly people: People;
  readonly timeZones: Readonly<Record<string, string>>;
  readonly state: DmPairStateSnapshot;
  readonly requestKey: string;
  readonly nowMs: number;
}

export const extractDmPromises = Effect.fn("dmExtras.promises.dm")(function* ({
  pair,
  rows,
  acted,
  people,
  timeZones,
  state,
  requestKey,
  nowMs,
}: ExtractDmPromisesOptions) {
  const cursor = Option.zipWith(state.promisesThroughAt, state.promisesThroughId, (at, id) => ({
    at,
    id,
  }));
  const { open, stored } = yield* loadOpenPromises({
    where: { pairMemberAId: pair.memberAId, pairMemberBId: pair.memberBId },
    byConversation: false,
    lineTimes: {},
  });
  const gated = yield* gatePromiseLines({
    source: "dm",
    acted,
    isNew: newSinceCursor(cursor),
    structured: [],
    open,
    people,
    timeZones,
  });

  yield* writePromiseGateLog({
    scope: {
      organizationId: pair.organizationId,
      source: "dm",
      requestKey: `${requestKey}-promise-gate`,
      privacy: true,
      pairMemberAId: pair.memberAId,
      pairMemberBId: pair.memberBId,
      teamId: null,
    },
    decisions: gated.decisions,
  }).pipe(
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Couldn't log DM promise gate decisions", {
        pairKey: pair.pairKey,
        cause: Cause.pretty(cause),
      }),
    ),
  );

  const scope = { open, conversationOf: {} };
  const { targets, openPromises } = scopedPromiseTargets({
    targets: promiseTargets({
      acted: gated.acted,
      cursor,
      changeGate: PROMISE_CHANGE_GATE,
      ...scope,
    }),
    ...scope,
  });
  const newest = Array.lastNonEmpty(rows);

  if (!Array.isNonEmptyReadonlyArray(targets)) {
    return yield* writePromiseCursor({ pair, through: newest });
  }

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
    requestKey: `${requestKey}-promise`,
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

  if (Option.isNone(extracted)) return;

  const { logId, answer, settlement } = extracted.value;
  const created = yield* writePromises(
    Array.map(settlement.promises, (promise) => ({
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
    })),
  );
  const changes = yield* applyPromiseChanges({
    source: "dm",
    stored,
    settlement,
    postOf: {},
    taskLogId: logId,
  });

  yield* settlePromiseTask({
    logId,
    answer,
    settlement,
    created,
    changes,
    minConfidence: PROMISE_MIN_CONFIDENCE,
  });
  yield* writePromiseCursor({ pair, through: newest });
});

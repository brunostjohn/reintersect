import type {
  ActivityDomainAct,
  ActivityOpenRequest,
  ActivityReason,
  ActivitySubjectRef,
} from "@reintersect/effect/schema";
import { PrismaService } from "@reintersect/database";
import { ActivityOpenRequestsSchema } from "@reintersect/effect/schema";
import { Array, Clock, Duration, Effect, HashSet, Option, pipe, Schema } from "effect";
import { applyActivityActs } from "#activity/applyActs";
import { selectActivityRowsForUpdate } from "#activity/rows";
import { updateActivityRowsWhere } from "#activity/updateRows";

export const CALL_SOON_STALE_AFTER = Duration.minutes(45);

export const CALL_LIVE_STALE_AFTER = Duration.hours(4);

export const URGENT_SWEEP_LIMIT = 500;

export const wakeDueSnoozes = Effect.gen(function* () {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;
  const due = yield* db.activityItem.findMany({
    where: { snoozedUntil: { lte: new Date(now) } },
    select: { memberId: true, subjectKey: true },
    take: URGENT_SWEEP_LIMIT,
  });

  const woken = yield* updateActivityRowsWhere({
    lock: due,
    select: selectActivityRowsForUpdate(due),
    update: (row) =>
      row.snoozedUntil !== null && row.snoozedUntil <= now ? { ...row, snoozedUntil: null } : row,
  });
  yield* Effect.annotateCurrentSpan({ wokenCount: woken });

  return woken;
}).pipe(Effect.withSpan("activity.sweep.wakeDueSnoozes"));

const STALE_AFTER: Readonly<Partial<Record<ActivityReason, Duration.Duration>>> = {
  callSoon: CALL_SOON_STALE_AFTER,
  callLive: CALL_LIVE_STALE_AFTER,
};

const CALL_JOIN_IDENTITY = /^call:([^:]+):join$/u;

export interface StaleCallRequestOptions {
  readonly request: Pick<ActivityOpenRequest, "reason" | "occurredAt">;
  readonly callId: Option.Option<string>;
  readonly endedCallIds: HashSet.HashSet<string>;
  readonly now: number;
}

export const isStaleCallRequest = ({
  request,
  callId,
  endedCallIds,
  now,
}: StaleCallRequestOptions) =>
  Option.match(Option.fromNullable(STALE_AFTER[request.reason]), {
    onNone: () => false,
    onSome: (staleAfter) =>
      now - request.occurredAt >= Duration.toMillis(staleAfter) ||
      Option.exists(callId, (id) => HashSet.has(endedCallIds, id)),
  });

const callIdOf = (subject: ActivitySubjectRef, request: ActivityOpenRequest) =>
  pipe(
    Option.fromNullable(CALL_JOIN_IDENTITY.exec(request.identity)),
    Option.flatMapNullable(([, callId]) => callId),
    Option.orElse(() =>
      subject.kind === "call" ? Option.some(subject.id) : Option.fromNullable(request.target),
    ),
  );

export const expireStaleCallRequests = Effect.gen(function* () {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;
  const items = yield* db.activityItem.findMany({
    where: { urgency: { gt: 0 }, hasOpenRequest: true, deletedAt: null },
    select: { memberId: true, subjectKind: true, subjectId: true, openRequests: true },
    take: URGENT_SWEEP_LIMIT,
  });
  const open = Array.flatMap(items, ({ memberId, subjectKind, subjectId, openRequests }) =>
    Array.map(
      Option.getOrElse(Schema.decodeUnknownOption(ActivityOpenRequestsSchema)(openRequests), () =>
        Array.empty<ActivityOpenRequest>(),
      ),
      (request) => {
        const subject: ActivitySubjectRef = { kind: subjectKind, id: subjectId };

        return { memberId, subject, request, callId: callIdOf(subject, request) };
      },
    ),
  );
  const ended = yield* db.call.findMany({
    where: {
      id: { in: Array.dedupe(Array.getSomes(Array.map(open, ({ callId }) => callId))) },
      OR: [{ endedAt: { not: null } }, { status: { in: ["ended", "cancelled"] } }],
    },
    select: { id: true },
  });
  const endedCallIds = HashSet.fromIterable(Array.map(ended, ({ id }) => id));
  const acts = Array.filterMap(open, ({ memberId, subject, request, callId }) =>
    isStaleCallRequest({ request, callId, endedCallIds, now })
      ? Option.some<ActivityDomainAct>({
          _tag: "requestCancelled",
          memberId,
          subject,
          requestIdentity: request.identity,
          at: now,
        })
      : Option.none(),
  );

  yield* applyActivityActs(acts);

  return acts.length;
}).pipe(Effect.withSpan("activity.sweep.expireStaleCallRequests"));

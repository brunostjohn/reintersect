import { COUNTERPART_PROMISE_TAG } from "@reintersect/agent-memory";
import { AGENT_MEMORY_CURRENT_WHERE, PrismaService } from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Array, Clock, Duration, Effect, HashSet, Option, pipe } from "effect";
import { Notifications } from "#exports/services/notifications";
import { memoryExtrasOn } from "#memory/extrasFlag";
import {
  INITIATION_MORNING_HOUR,
  initiationTimeZone,
  memberDay,
  memberLocalHour,
} from "#memory/initiations/limits";

export const OVERDUE_NUDGE_WINDOW_DAYS = 3;

const OVERDUE_SCAN_LIMIT = 500;

const OVERDUE_SCAN_JOB = "scan-overdue-counterpart-promises";

const OVERDUE_CLAIM_TTL = Duration.days(OVERDUE_NUDGE_WINDOW_DAYS + 2);

const DAY_MILLIS = Duration.toMillis(Duration.days(1));

const ISO_DATE_LENGTH = 10;

const UTC_MIDNIGHT = "T00:00:00.000Z";

export const counterpartPromiseOverdueClaimKey = (memoryId: string) =>
  `calls::counterpartPromiseOverdue::{${memoryId}}`;

export interface DaysOverdueOptions {
  readonly dueAt: Date;
  readonly now: Date;
  readonly timeZone: string | null;
}

export const daysOverdue = ({ dueAt, now, timeZone }: DaysOverdueOptions) => {
  const today = memberDay({ now, timeZone: initiationTimeZone(timeZone) });
  const dueDay = dueAt.toISOString().slice(0, ISO_DATE_LENGTH);

  return Math.round(
    (Date.parse(`${today}${UTC_MIDNIGHT}`) - Date.parse(`${dueDay}${UTC_MIDNIGHT}`)) / DAY_MILLIS,
  );
};

export const overdueNudgeDue = (options: DaysOverdueOptions) => {
  const late = daysOverdue(options);

  return (
    late >= 1 &&
    late <= OVERDUE_NUDGE_WINDOW_DAYS &&
    memberLocalHour({ now: options.now, timeZone: options.timeZone }) >= INITIATION_MORNING_HOUR
  );
};

const overdueCandidates = Effect.fn("calls.counterparts.overdue.candidates")(function* (now: Date) {
  const db = yield* PrismaService;

  const rows = yield* db.agentMemory.findMany({
    where: {
      tag: COUNTERPART_PROMISE_TAG,
      kind: "commitment",
      scopeKind: "circle",
      keptAt: null,
      ...AGENT_MEMORY_CURRENT_WHERE,
      dueAt: {
        gte: new Date(now.getTime() - (OVERDUE_NUDGE_WINDOW_DAYS + 2) * DAY_MILLIS),
        lt: now,
      },
      OR: [{ validUntil: null }, { validUntil: { gt: now } }],
    },
    orderBy: [{ dueAt: "asc" }, { id: "asc" }],
    take: OVERDUE_SCAN_LIMIT,
    select: {
      id: true,
      organizationId: true,
      dueAt: true,
      provenance: {
        where: { sourceKind: "call", callId: { not: null } },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        take: 1,
        select: {
          call: {
            select: {
              id: true,
              createdBy: {
                select: { userId: true, timeZone: true, deactivated: true },
              },
            },
          },
        },
      },
    },
  });

  return Array.filterMap(rows, ({ dueAt, id, organizationId, provenance }) =>
    pipe(
      Array.head(provenance),
      Option.flatMap(({ call }) => Option.fromNullable(call)),
      Option.filter(({ createdBy }) => !createdBy.deactivated),
      Option.flatMap(({ createdBy, id: callId }) =>
        Option.map(Option.fromNullable(dueAt), (due) => ({
          callId,
          dueAt: due,
          id,
          organizationId,
          organizer: createdBy,
        })),
      ),
      Option.filter(({ dueAt: due, organizer }) =>
        overdueNudgeDue({ dueAt: due, now, timeZone: organizer.timeZone }),
      ),
    ),
  );
});

type OverdueCandidate = Effect.Effect.Success<ReturnType<typeof overdueCandidates>>[number];

const extrasKey = ({ organizationId, organizer }: OverdueCandidate) =>
  `${organizationId}:${organizer.userId}`;

const nudgeOnce = Effect.fn("calls.counterparts.overdue.nudge")(function* ({
  callId,
  id: memoryId,
}: OverdueCandidate) {
  const notify = yield* Notifications;
  const redis = yield* RedisClientService;

  const claimKey = counterpartPromiseOverdueClaimKey(memoryId);
  const claimed = yield* redis.setIfAbsent(claimKey, "1", OVERDUE_CLAIM_TTL);

  if (!claimed) return false;

  yield* notify("counterpart-promise-overdue", {
    payload: { callId, memoryId },
    idempotencyKey: memoryId,
  }).pipe(Effect.tapError(() => redis.delete(claimKey).pipe(Effect.ignore)));

  return true;
});

export const scanOverdueCounterpartPromises = Effect.gen(function* () {
  const now = new Date(yield* Clock.currentTimeMillis);
  const candidates = yield* overdueCandidates(now);
  const extrasOn = yield* Effect.forEach(
    Array.dedupeWith(candidates, (left, right) => extrasKey(left) === extrasKey(right)),
    (candidate) =>
      memoryExtrasOn({
        job: OVERDUE_SCAN_JOB,
        organizationId: candidate.organizationId,
        userId: candidate.organizer.userId,
      }).pipe(Effect.map((on) => Option.liftPredicate(extrasKey(candidate), () => on))),
    { concurrency: 4 },
  ).pipe(Effect.map((keys) => HashSet.fromIterable(Array.getSomes(keys))));
  const nudged = yield* Effect.forEach(
    Array.filter(candidates, (candidate) => HashSet.has(extrasOn, extrasKey(candidate))),
    (candidate) =>
      nudgeOnce(candidate).pipe(
        Effect.catchAllCause((cause) =>
          Effect.logWarning("Could not nudge an overdue counterpart promise", {
            memoryId: candidate.id,
            cause,
          }).pipe(Effect.as(false)),
        ),
      ),
    { concurrency: 1 },
  );

  yield* Effect.annotateCurrentSpan({
    "calls.counterpart_promise.overdue_candidates": candidates.length,
    "calls.counterpart_promise.overdue_nudged": Array.filter(nudged, Boolean).length,
  });
});

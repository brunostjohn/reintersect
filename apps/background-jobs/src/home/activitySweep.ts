import type { ActivityReason, ActivityReasonEntry } from "@reintersect/effect/schema";
import { PrismaService } from "@reintersect/database";
import { ActivityReasonEntriesSchema } from "@reintersect/effect/schema";
import { Array, Clock, Duration, Effect, HashSet, Option, pipe, Record, Schema } from "effect";
import { removeActivityBySourceKeys } from "#lib/notifications/activityWriter";

export const CALL_SOON_STALE_AFTER = Duration.minutes(45);

export const CALL_LIVE_STALE_AFTER = Duration.hours(4);

export const URGENT_SWEEP_LIMIT = 500;

const VISIBLE_OR_SNOOZED = ["new", "seen", "snoozed"] as const;

export const wakeDueSnoozes = Effect.gen(function* () {
  const db = yield* PrismaService;

  const now = new Date(yield* Clock.currentTimeMillis);
  const { count } = yield* db.activityItem.updateMany({
    where: { state: "snoozed", snoozedUntil: { lte: now } },
    data: { state: "new", snoozedUntil: null, snoozeUntilReply: false, snoozedReason: null },
  });

  yield* Effect.annotateCurrentSpan({ wokenCount: count });

  return count;
}).pipe(Effect.withSpan("activity.sweep.wakeDueSnoozes"));

interface StaleCallEntryOptions {
  readonly entry: ActivityReasonEntry;
  readonly endedCallIds: HashSet.HashSet<string>;
  readonly now: number;
}

const STALE_AFTER: Readonly<Partial<Record<ActivityReason, Duration.Duration>>> = {
  callSoon: CALL_SOON_STALE_AFTER,
  callLive: CALL_LIVE_STALE_AFTER,
};

export const isStaleCallEntry = ({ entry, endedCallIds, now }: StaleCallEntryOptions) =>
  Option.match(Option.fromNullable(STALE_AFTER[entry.reason]), {
    onNone: () => false,
    onSome: (staleAfter) =>
      now - entry.at >= Duration.toMillis(staleAfter) ||
      Option.exists(Option.fromNullable(entry.target), (callId) =>
        HashSet.has(endedCallIds, callId),
      ),
  });

const callIdOf = (subjectKind: string, subjectId: string, entry: ActivityReasonEntry) =>
  subjectKind === "call" ? Option.some(subjectId) : Option.fromNullable(entry.target);

export const expireStaleCallUrgency = Effect.gen(function* () {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;
  const items = yield* db.activityItem.findMany({
    where: { urgency: { gt: 0 }, state: { in: [...VISIBLE_OR_SNOOZED] } },
    select: { memberId: true, subjectKind: true, subjectId: true, reasons: true },
    take: URGENT_SWEEP_LIMIT,
  });
  const decoded = Array.map(items, (item) => ({
    ...item,
    entries: Option.getOrElse(
      Schema.decodeUnknownOption(ActivityReasonEntriesSchema)(item.reasons),
      () => Array.empty<ActivityReasonEntry>(),
    ),
  }));
  const callIds = pipe(
    decoded,
    Array.flatMap(({ subjectKind, subjectId, entries }) =>
      Array.filterMap(entries, (entry) => callIdOf(subjectKind, subjectId, entry)),
    ),
    Array.dedupe,
  );
  const ended = yield* db.call.findMany({
    where: {
      id: { in: callIds },
      OR: [{ endedAt: { not: null } }, { status: { in: ["ended", "cancelled"] } }],
    },
    select: { id: true },
  });
  const endedCallIds = HashSet.fromIterable(Array.map(ended, ({ id }) => id));
  const staleByMember = pipe(
    decoded,
    Array.flatMap(({ memberId, subjectKind, subjectId, entries }) =>
      Array.filterMap(entries, (entry) =>
        isStaleCallEntry({
          entry: { ...entry, target: Option.getOrNull(callIdOf(subjectKind, subjectId, entry)) },
          endedCallIds,
          now,
        })
          ? Option.some({ memberId, sourceKey: entry.sourceKey })
          : Option.none(),
      ),
    ),
    Array.groupBy(({ memberId }) => memberId),
  );

  yield* Effect.forEach(
    Record.toEntries(staleByMember),
    ([memberId, stale]) =>
      removeActivityBySourceKeys({
        memberIds: [memberId],
        sourceKeys: Array.map(stale, ({ sourceKey }) => sourceKey),
      }),
    { concurrency: 4, discard: true },
  );

  return Record.size(staleByMember);
}).pipe(Effect.withSpan("activity.sweep.expireStaleCallUrgency"));

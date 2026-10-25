import type { Prisma } from "@reintersect/database";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Duration, Effect, Option, pipe } from "effect";
import { OVERDUE_NUDGE_WINDOW_DAYS, overdueNudgeDue } from "#calls/counterparts/overdue";
import { Notifications } from "#exports/services/notifications";

export const EXTERNAL_PROMISE_OVERDUE_NOTIFICATION = "external-promise-overdue";

const OVERDUE_SCAN_LIMIT = 500;

const DAY_MILLIS = Duration.toMillis(Duration.days(1));

const NUDGE_RECIPIENT_SELECT = { id: true, deactivated: true, timeZone: true } as const;

const OVERDUE_PROMISE_SELECT = {
  id: true,
  dueAt: true,
  owedTo: { select: NUDGE_RECIPIENT_SELECT },
  call: { select: { createdBy: { select: NUDGE_RECIPIENT_SELECT } } },
} satisfies Prisma.PersonPromiseSelect;

export type OverdueExternalPromiseRow = Prisma.PersonPromiseGetPayload<{
  select: typeof OVERDUE_PROMISE_SELECT;
}>;

export const externalPromiseNudgeRecipient = ({ owedTo, call }: OverdueExternalPromiseRow) =>
  pipe(
    Option.fromNullable(call?.createdBy),
    Option.orElse(() => Option.fromNullable(owedTo)),
    Option.filter(({ deactivated }) => !deactivated),
  );

const overdueExternalPromises = Effect.fn("people.externalPromises.overdue")(function* (now: Date) {
  const db = yield* PrismaService;

  const rows = yield* db.personPromise.findMany({
    where: {
      status: "open",
      overdueNotifiedAt: null,
      dueAt: {
        gte: new Date(now.getTime() - (OVERDUE_NUDGE_WINDOW_DAYS + 2) * DAY_MILLIS),
        lt: now,
      },
    },
    orderBy: [{ dueAt: "asc" }, { id: "asc" }],
    take: OVERDUE_SCAN_LIMIT,
    select: OVERDUE_PROMISE_SELECT,
  });

  return Array.filterMap(rows, (row) =>
    Option.flatMap(
      Option.all({ dueAt: Option.fromNullable(row.dueAt), to: externalPromiseNudgeRecipient(row) }),
      ({ dueAt, to }) =>
        Option.liftPredicate({ id: row.id, memberId: to.id }, () =>
          overdueNudgeDue({ dueAt, now, timeZone: to.timeZone }),
        ),
    ),
  );
});

const nudgeOnce = Effect.fn("people.externalPromises.nudge")(function* (id: string) {
  const db = yield* PrismaService;
  const notify = yield* Notifications;

  const now = new Date(yield* Clock.currentTimeMillis);
  const claimed = yield* db.personPromise.updateMany({
    where: { id, status: "open", overdueNotifiedAt: null },
    data: { overdueNotifiedAt: now },
  });

  if (claimed.count === 0) return false;

  yield* notify(EXTERNAL_PROMISE_OVERDUE_NOTIFICATION, {
    payload: { personPromiseId: id },
    idempotencyKey: id,
  }).pipe(
    Effect.tapError(() =>
      db.personPromise
        .updateMany({ where: { id, overdueNotifiedAt: now }, data: { overdueNotifiedAt: null } })
        .pipe(Effect.ignore),
    ),
  );

  return true;
});

export const scanOverdueExternalPromises = Effect.gen(function* () {
  const now = new Date(yield* Clock.currentTimeMillis);
  const candidates = yield* overdueExternalPromises(now);
  const nudged = yield* Effect.forEach(
    candidates,
    ({ id }) =>
      nudgeOnce(id).pipe(
        Effect.catchAll((error) =>
          Effect.logWarning("Could not nudge an overdue outside promise", {
            personPromiseId: id,
            error,
          }).pipe(Effect.as(false)),
        ),
      ),
    { concurrency: 1 },
  );

  yield* Effect.annotateCurrentSpan({
    "people.external_promise.overdue_candidates": candidates.length,
    "people.external_promise.overdue_nudged": Array.filter(nudged, Boolean).length,
  });
});

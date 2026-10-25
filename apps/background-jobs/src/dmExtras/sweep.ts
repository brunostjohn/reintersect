import type { Prisma } from "@reintersect/database";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, DateTime, Duration, Effect, Option } from "effect";
import { Notifications } from "#exports/services/notifications";
import { PUBLISHED_COMMENT, PUBLISHED_DM } from "#lib/publishedMessages";
import {
  DM_EXTRAS_NOTIFY_OPTIONS,
  FOLLOW_UP_SWEEP_BATCH,
  PROMISE_DUE_SOON,
  PROMISE_IDLE_CHECK_WINDOW,
  PROMISE_OVERDUE_AFTER,
  PROMISE_SWEEP_BATCH,
} from "./constants.ts";
import { DmExtrasScheduling } from "./scheduling.ts";

export const queuePromiseChecks = Effect.fn("dmExtras.sweep.promiseChecks")(function* (
  nowMs: number,
) {
  const db = yield* PrismaService;
  const scheduling = yield* DmExtrasScheduling;

  const now = new Date(nowMs);
  const overdueBefore = new Date(nowMs - Duration.toMillis(PROMISE_OVERDUE_AFTER));
  const today = DateTime.unsafeMake(nowMs).pipe(DateTime.startOf("day"));
  const day = DateTime.formatIsoDateUtc(today);
  const [due, overdue, idle] = yield* Effect.all([
    db.memberPromise.findMany({
      where: {
        status: "open",
        dueNotifiedAt: null,
        overdueNotifiedAt: null,
        dueAt: { lte: new Date(nowMs + Duration.toMillis(PROMISE_DUE_SOON)), gt: overdueBefore },
      },
      orderBy: { dueAt: "asc" },
      take: PROMISE_SWEEP_BATCH,
      select: { id: true, dueAt: true, updatedAt: true },
    }),
    db.memberPromise.findMany({
      where: { status: "open", overdueNotifiedAt: null, dueAt: { lte: overdueBefore } },
      orderBy: { dueAt: "asc" },
      take: PROMISE_SWEEP_BATCH,
      select: { id: true, dueAt: true, updatedAt: true },
    }),
    db.memberPromise.findMany({
      where: {
        status: "open",
        dueAt: null,
        createdAt: { gte: new Date(nowMs - Duration.toMillis(PROMISE_IDLE_CHECK_WINDOW)) },
        OR: [
          { check: { is: null } },
          {
            check: {
              is: {
                checkedAt: { lt: DateTime.toDate(today) },
                undoneAt: null,
                verdict: { notIn: ["done", "notPromise"] },
              },
            },
          },
        ],
      },
      orderBy: { createdAt: "asc" },
      take: PROMISE_SWEEP_BATCH,
      select: { id: true },
    }),
  ]);

  yield* Effect.forEach(
    due,
    ({ id, dueAt, updatedAt }) =>
      Effect.transposeMapOption(Option.fromNullable(dueAt), (at) =>
        scheduling.promiseCheck({
          promiseId: id,
          phase: "due",
          dueAt: at.getTime(),
          checkKey: `${at.getTime()}:due:${updatedAt.getTime()}`,
        }),
      ),
    { discard: true },
  );
  yield* Effect.forEach(
    overdue,
    ({ id, dueAt, updatedAt }) =>
      Effect.transposeMapOption(Option.fromNullable(dueAt), (at) =>
        scheduling.promiseCheck({
          promiseId: id,
          phase: "overdue",
          dueAt: at.getTime(),
          checkKey: `${at.getTime()}:overdue:${updatedAt.getTime()}`,
        }),
      ),
    { discard: true },
  );
  yield* Effect.forEach(
    idle,
    ({ id }) =>
      scheduling.promiseCheck({
        promiseId: id,
        phase: "idle",
        dueAt: null,
        checkKey: `idle:${day}`,
      }),
    { discard: true },
  );
  yield* db.memberPromise.updateMany({
    where: { id: { in: Array.map(due, ({ id }) => id) }, dueNotifiedAt: null },
    data: { dueNotifiedAt: now },
  });
  yield* db.memberPromise.updateMany({
    where: { id: { in: Array.map(overdue, ({ id }) => id) }, overdueNotifiedAt: null },
    data: { overdueNotifiedAt: now },
  });

  return { due: due.length, overdue: overdue.length, idle: idle.length };
});

const FOLLOW_UP_SELECT = {
  id: true,
  kind: true,
  memberId: true,
  partnerMemberId: true,
  dueAt: true,
  dmMessage: { select: { createdAt: true } },
  chatMessage: { select: { id: true, postId: true, createdAt: true } },
} satisfies Prisma.FollowUpSelect;

type DueFollowUp = Prisma.FollowUpGetPayload<{ select: typeof FOLLOW_UP_SELECT }>;

const dmReplied = Effect.fn("dmExtras.sweep.dmReplied")(function* (followUp: DueFollowUp) {
  const db = yield* PrismaService;

  if (followUp.dmMessage === null || followUp.partnerMemberId === null) return false;

  const replies = yield* db.memberChatMessage.count({
    where: {
      ...PUBLISHED_DM,
      kind: "message",
      fromMemberId: followUp.partnerMemberId,
      toMemberId: followUp.memberId,
      createdAt: { gt: followUp.dmMessage.createdAt },
    },
  });

  return replies > 0;
});

const chatReplied = Effect.fn("dmExtras.sweep.chatReplied")(function* (followUp: DueFollowUp) {
  const db = yield* PrismaService;

  if (followUp.chatMessage === null) return false;

  const { id, postId, createdAt } = followUp.chatMessage;
  const replies = yield* db.teamMessageBoardPostComment.count({
    where: {
      ...PUBLISHED_COMMENT,
      authorId: { not: followUp.memberId },
      OR: [
        { replyToMessageId: id },
        { repliesToId: id },
        ...(postId === null ? [] : [{ postId, createdAt: { gt: createdAt } }]),
      ],
    },
  });

  return replies > 0;
});

const wasAnswered = (followUp: DueFollowUp) =>
  followUp.kind === "remindMe"
    ? Effect.succeed(false)
    : Effect.map(
        Effect.all([dmReplied(followUp), chatReplied(followUp)]),
        ([dm, chat]) => dm || chat,
      );

export const fireDueFollowUps = Effect.fn("dmExtras.sweep.followUps")(function* (nowMs: number) {
  const db = yield* PrismaService;
  const notify = yield* Notifications;

  const now = new Date(nowMs);
  const due = yield* db.followUp.findMany({
    where: { status: "pending", dueAt: { lte: now } },
    orderBy: { dueAt: "asc" },
    take: FOLLOW_UP_SWEEP_BATCH,
    select: FOLLOW_UP_SELECT,
  });
  const checked = yield* Effect.forEach(due, (followUp) =>
    Effect.map(wasAnswered(followUp), (replied) => ({ followUp, answered: replied })),
  );
  const [toFire, answered] = Array.partition(checked, ({ answered: done }) => done);

  yield* db.followUp.updateMany({
    where: { id: { in: Array.map(answered, ({ followUp }) => followUp.id) }, status: "pending" },
    data: { status: "answered", closedAt: now },
  });
  yield* Effect.forEach(
    toFire,
    ({ followUp }) =>
      notify("follow-up-due", {
        payload: { followUpId: followUp.id },
        idempotencyKey: `${followUp.id}-${followUp.dueAt.getTime()}`,
        ...DM_EXTRAS_NOTIFY_OPTIONS,
      }),
    { discard: true },
  );
  yield* db.followUp.updateMany({
    where: { id: { in: Array.map(toFire, ({ followUp }) => followUp.id) }, status: "pending" },
    data: { status: "fired", firedAt: now },
  });

  return { fired: toFire.length, answered: answered.length };
});

export const sweepDmExtras = Effect.gen(function* () {
  const nowMs = yield* Clock.currentTimeMillis;

  const checks = yield* queuePromiseChecks(nowMs);
  const followUps = yield* fireDueFollowUps(nowMs);

  yield* Effect.annotateCurrentSpan({
    "dm_extras.promise_checks_due": checks.due,
    "dm_extras.promise_checks_overdue": checks.overdue,
    "dm_extras.promise_checks_idle": checks.idle,
    "dm_extras.follow_ups_fired": followUps.fired,
    "dm_extras.follow_ups_answered": followUps.answered,
  });
});

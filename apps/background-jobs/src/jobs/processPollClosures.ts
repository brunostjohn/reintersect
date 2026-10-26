import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { Cause, Clock, Effect, Exit, Schema } from "effect";
import { ProcessPollClosuresDefinition } from "#jobDefinitions/processPollClosures";
import { implementJob } from "#lib/jobs/index";
import { NO_ACTIVITY_PUSHES } from "#lib/notifications/activityPush";
import { deliverCreatedNotifications } from "#lib/notifications/util";
import { PollClosedNotification } from "#notifications/pollClosed";

const processPoll = Effect.fn("ProcessPollClosuresJob.processPoll")(function* (pollId: string) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  const parent = yield* db.poll.findUnique({ where: { id: pollId }, select: { postId: true } });
  if (!parent) return;

  const result = yield* db.$transaction(
    Effect.gen(function* () {
      yield* db.$queryRawUnsafe(
        'SELECT "id" FROM "TeamMessageBoardPost" WHERE "id" = $1 FOR UPDATE',
        parent.postId,
      );

      const now = new Date(yield* Clock.currentTimeMillis);
      const deadlineClosure = yield* db.poll.updateMany({
        where: { id: pollId, closedAt: null, closesAt: { lte: now } },
        data: { closedAt: now, closedByMemberId: null, closureVersion: { increment: 1 } },
      });
      const poll = yield* db.poll.findUnique({
        where: { id: pollId },
        include: {
          author: { select: { id: true, userId: true, organizationId: true } },
          votes: { select: { memberId: true }, distinct: ["memberId"] },
        },
      });
      if (!poll || poll.closedAt === null || poll.notifiedClosureVersion >= poll.closureVersion)
        return;

      const notifications = yield* PollClosedNotification.run(
        { pollId, closureVersion: poll.closureVersion },
        { deferDelivery: true },
      );
      yield* db.poll.update({
        where: { id: pollId },
        data: { notifiedClosureVersion: poll.closureVersion },
      });

      return {
        closureVersion: poll.closureVersion,
        notifications: notifications ?? [],
        deadlineClosure: deadlineClosure.count > 0,
        poll,
      };
    }),
  );
  if (!result) return;

  const current = yield* db.poll.findFirst({
    where: { id: pollId, closedAt: { not: null }, closureVersion: result.closureVersion },
    select: { id: true },
  });

  yield* deliverCreatedNotifications({
    notifications: result.notifications,
    alertMemberIds: result.notifications.map(({ memberId }) => memberId),
    pushPolicy: NO_ACTIVITY_PUSHES,
  }).pipe(Effect.when(() => current !== null));

  yield* analytics
    .capture({
      event: "poll_closed",
      subject: {
        userId: result.poll.author.userId,
        memberId: result.poll.author.id,
        orgId: result.poll.author.organizationId,
      },
      properties: {
        poll_id: pollId,
        conversation_id: parent.postId,
        reason: "deadline",
        respondent_count: result.poll.votes.length,
        closure_version: result.closureVersion,
        $insert_id: `poll_closed:${pollId}:${result.closureVersion}`,
      },
    })
    .pipe(Effect.when(() => result.deadlineClosure));
});

export const ProcessPollClosures = implementJob(ProcessPollClosuresDefinition, {
  run: Effect.fn("ProcessPollClosuresJob.run")(function* ({ pollId }) {
    const db = yield* PrismaService;

    const now = new Date(yield* Clock.currentTimeMillis);
    const pending = yield* db
      .$queryRawUnsafe(
        'SELECT "id" FROM "Poll" WHERE ($1::text IS NULL OR "id" = $1) AND (("closedAt" IS NULL AND "closesAt" <= $2) OR ("closedAt" IS NOT NULL AND "notifiedClosureVersion" < "closureVersion"))',
        pollId ?? null,
        now,
      )
      .pipe(
        Effect.flatMap(Schema.decodeUnknown(Schema.Array(Schema.Struct({ id: Schema.String })))),
      );

    const exits = yield* Effect.forEach(pending, ({ id }) => Effect.exit(processPoll(id)));
    const causes = exits.filter(Exit.isFailure).map((exit) => exit.cause);
    if (causes.length === 0) return;

    yield* Effect.annotateCurrentSpan({ failedPolls: causes.length, pendingPolls: pending.length });
    return yield* Effect.failCause(causes.reduce(Cause.parallel));
  }),
});

import type { EffectToolFn } from "@reintersect/effect/ai";
import type { FinishedActionOutcome } from "./ledgerTypes";
import type { CircleAgentModeTraits } from "./modes";
import { Tool } from "@effect/ai";
import { PrismaService } from "@reintersect/database";
import { InvocationStatus } from "@reintersect/effect/ai";
import { AnalyticsService, CurrentUser } from "@reintersect/effect/services";
import { Clock, Duration, Effect, Either, Option, Schema } from "effect";
import { ToolExecutionFailedError, withSafeToolFailure } from "#ai/tools/lib";
import {
  CHECK_BACK_ABOUT_MAX_LENGTH,
  CHECK_BACK_MAX_LEAD,
  CHECK_BACK_MIN_LEAD,
  CircleAgentCheckBackScheduling,
} from "./checkBackTypes";
import { CircleAgentWriteLedger } from "./ledgerTypes";
import { localTimeLabel, memberTimeZone, parseLocalTime } from "./localTime";
import { allowsWrite } from "./modes";
import { CircleAgentToolTurn } from "./toolkitTypes";

const CHECK_BACK_LIMIT_MESSAGE =
  "You may schedule one check back per turn, and this turn already tried, so nothing new was scheduled.";

const CHECK_BACK_FAILED_MESSAGE =
  "The check back could not be scheduled because of an internal error. Say plainly that it is not scheduled.";

const UNREADABLE_TIME_MESSAGE =
  "The time could not be read. Pass at as a local date and time like 2026-10-02T09:00.";

const TOO_SOON_MESSAGE =
  "That time is less than 10 minutes away. Pick a time at least 10 minutes from now.";

const TOO_LATE_MESSAGE =
  "That time is more than 30 days away. Pick a time within the next 30 days.";

export const checkBackOffered = (traits: CircleAgentModeTraits) => allowsWrite(traits, "checkBack");

export const ScheduleCheckBack = Tool.make("ScheduleCheckBack", {
  description:
    "Come back to this thread later and nudge it if something is still open. Use it only when the person asking wants you to check back or follow up later. Your reply must say when you will check back. Scheduling a new check back replaces an earlier pending one in this thread. At most one per turn.",
  parameters: {
    at: Schema.String.annotations({
      description:
        "When to check back, as a local date and time in the asker's time zone, like 2026-10-02T09:00. It must be at least 10 minutes and at most 30 days from now.",
    }),
    about: Schema.propertySignature(
      Schema.Trim.pipe(Schema.minLength(1), Schema.maxLength(CHECK_BACK_ABOUT_MAX_LENGTH)),
    ).annotations({
      description:
        "What to check on, in one plain sentence of at most 300 characters, such as whether Theo shared the rollback plan.",
    }),
  },
  success: Schema.Struct({
    scheduled: Schema.Literal(true).annotations({ description: "The check back is scheduled." }),
    at: Schema.String.annotations({
      description: "When you will check back, in the asker's time zone. Say this in your reply.",
    }),
  }),
  failure: ToolExecutionFailedError,
  dependencies: [
    CurrentUser,
    PrismaService,
    AnalyticsService,
    CircleAgentToolTurn,
    CircleAgentWriteLedger,
    CircleAgentCheckBackScheduling,
  ],
})
  .annotate(Tool.Title, "Schedule a check back")
  .annotate(InvocationStatus, {
    invoking: "Scheduling a check back",
    invoked: "Scheduled a check back",
  })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, false);

const refused = (message: string) => new ToolExecutionFailedError({ guidance: message, message });

interface CheckBackDueOptions {
  readonly at: string;
  readonly timeZone: string | null;
  readonly now: number;
}

export const checkBackDue = ({ at, timeZone, now }: CheckBackDueOptions) =>
  Option.match(parseLocalTime(at, memberTimeZone(timeZone)), {
    onNone: () => Either.left(UNREADABLE_TIME_MESSAGE),
    onSome: (dueAt) => {
      const lead = dueAt.getTime() - now;

      if (lead < Duration.toMillis(CHECK_BACK_MIN_LEAD)) return Either.left(TOO_SOON_MESSAGE);
      if (lead > Duration.toMillis(CHECK_BACK_MAX_LEAD)) return Either.left(TOO_LATE_MESSAGE);

      return Either.right(dueAt);
    },
  });

export interface CreateCheckBackOptions {
  readonly organizationId: string;
  readonly postId: string;
  readonly threadRootId: string;
  readonly requestedByMemberId: string;
  readonly promiseReplyId: string;
  readonly about: string;
  readonly dueAt: Date;
  readonly now: number;
}

export const createCheckBack = Effect.fn("circleAgent.checkBack.create")(function* ({
  organizationId,
  postId,
  threadRootId,
  requestedByMemberId,
  promiseReplyId,
  about,
  dueAt,
  now,
}: CreateCheckBackOptions) {
  const db = yield* PrismaService;
  const scheduling = yield* CircleAgentCheckBackScheduling;

  const created = yield* db.circleAgentCheckBack.create({
    data: {
      organizationId,
      postId,
      threadRootId,
      requestedByMemberId,
      promiseReplyId,
      about,
      dueAt,
      createdAt: new Date(now),
    },
    select: { id: true },
  });

  yield* scheduling
    .scheduleCheckBack({ checkBackId: created.id, delay: Duration.millis(dueAt.getTime() - now) })
    .pipe(
      Effect.tapError(() =>
        db.circleAgentCheckBack.updateMany({
          where: { id: created.id, status: "pending" },
          data: { status: "cancelled" },
        }),
      ),
    );

  return created.id;
});

interface WriteCheckBackOptions {
  readonly about: string;
  readonly dueAt: Date;
  readonly now: number;
}

const writeCheckBack = Effect.fn("circleAgent.checkBack.write")(function* ({
  about,
  dueAt,
  now,
}: WriteCheckBackOptions) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;
  const member = yield* CurrentUser;
  const turn = yield* CircleAgentToolTurn;

  const threadRootId = turn.threadRootId ?? turn.promiseReplyId;
  const checkBackId = yield* createCheckBack({
    organizationId: turn.organizationId,
    postId: turn.postId,
    threadRootId,
    requestedByMemberId: member.memberId,
    promiseReplyId: turn.promiseReplyId,
    about,
    dueAt,
    now,
  });
  const delay = Duration.millis(dueAt.getTime() - now);

  yield* db.circleAgentCheckBack.updateMany({
    where: { postId: turn.postId, threadRootId, status: "pending", id: { not: checkBackId } },
    data: { status: "cancelled" },
  });
  yield* analytics
    .forSubject({ circleId: turn.circleId, ...member })
    .capture("circle_agent_check_back_scheduled", {
      lead_minutes: Math.round(Duration.toMinutes(delay)),
      $insert_id: `circle-agent-check-back-scheduled-${checkBackId}`,
    });

  return checkBackId;
});

const checkBackOutcome = (attempt: Either.Either<string, string>): FinishedActionOutcome =>
  Either.match(attempt, {
    onRight: (checkBackId) => ({
      status: "succeeded",
      targetUrl: Option.none(),
      targetRef: Option.some(checkBackId),
      failureCategory: Option.none(),
    }),
    onLeft: () => ({
      status: "failed",
      targetUrl: Option.none(),
      targetRef: Option.none(),
      failureCategory: Option.some("unknown"),
    }),
  });

export const ScheduleCheckBackLive = Effect.fn("circleAgent.ScheduleCheckBackLive")(function* ({
  at,
  about,
}: Tool.Parameters<typeof ScheduleCheckBack>): EffectToolFn<typeof ScheduleCheckBack> {
  const ledger = yield* CircleAgentWriteLedger;
  const { timeZone } = yield* CircleAgentToolTurn;

  const now = yield* Clock.currentTimeMillis;
  const due = checkBackDue({ at, timeZone, now });

  if (Either.isLeft(due)) return yield* refused(due.left);

  const admitted = yield* withSafeToolFailure(
    ledger.admit({ kind: "checkBack", toolName: ScheduleCheckBack.name }),
  );

  if (Option.isNone(admitted)) return yield* refused(CHECK_BACK_LIMIT_MESSAGE);

  const attempt = yield* writeCheckBack({ about, dueAt: due.right, now }).pipe(
    Effect.map((checkBackId) => Either.right(checkBackId)),
    Effect.catchAll((cause) =>
      Effect.logError("Circle agent check back failed", { cause }).pipe(
        Effect.as(Either.left(CHECK_BACK_FAILED_MESSAGE)),
      ),
    ),
  );

  yield* ledger.finish({ actionId: admitted.value, outcome: checkBackOutcome(attempt) });
  yield* Effect.annotateCurrentSpan({
    "circle_agent.check_back_scheduled": Either.isRight(attempt),
  });

  return yield* Either.match(attempt, {
    onLeft: (message) => Effect.fail(refused(message)),
    onRight: () =>
      Effect.succeed({
        scheduled: true as const,
        at: localTimeLabel(due.right, memberTimeZone(timeZone)),
      }),
  });
});

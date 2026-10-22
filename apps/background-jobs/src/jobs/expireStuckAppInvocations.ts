import type { Prisma } from "@reintersect/database/generatedClient";
import { PrismaService } from "@reintersect/database";
import {
  AnalyticsService,
  APP_INVOCATION_ANSWER_DEADLINE,
  failAppInvocation,
  installAnalyticsKind,
  isAppPreviewTry,
} from "@reintersect/effect/services";
import { Clock, Duration, Effect, Match, Option } from "effect";
import { ExpireStuckAppInvocationsDefinition } from "#jobDefinitions/expireStuckAppInvocations";
import { implementJob } from "#lib/jobs/index";

const STUCK_RUNNING_GRACE = Duration.seconds(60);

const STUCK_RUNNING_AFTER = Duration.sum(APP_INVOCATION_ANSWER_DEADLINE, STUCK_RUNNING_GRACE);

const EXPIRY_PAGE_SIZE = 200;

const EXPIRY_CONCURRENCY = 4;

const EXPIRY_REASON = "timeout";

const STUCK_INVOCATION_SELECT = {
  id: true,
  kind: true,
  name: true,
  appId: true,
  organizationId: true,
  invokerMemberId: true,
  teamId: true,
  partnerMemberId: true,
  targetMessageId: true,
  invoker: { select: { userId: true } },
  install: { select: { kind: true } },
  targetComment: { select: { streamEntry: { select: { id: true } } } },
} as const satisfies Prisma.AppInvocationSelect;

type StuckInvocation = Prisma.AppInvocationGetPayload<{
  select: typeof STUCK_INVOCATION_SELECT;
}>;

const actionHost = ({ targetMessageId, targetComment }: StuckInvocation) =>
  Option.match(Option.fromNullable(targetComment), {
    onNone: () => (targetMessageId === null ? ("conversation" as const) : ("dm_message" as const)),
    onSome: ({ streamEntry }) =>
      streamEntry === null ? ("reply" as const) : ("chat_message" as const),
  });

const captureExpiry = Effect.fn("jobs.expireStuckAppInvocations.capture")(function* (
  invocation: StuckInvocation,
) {
  const analytics = yield* AnalyticsService;

  const session = analytics.forSubject({
    userId: invocation.invoker.userId,
    orgId: invocation.organizationId,
    memberId: invocation.invokerMemberId,
    ...(invocation.teamId === null ? {} : { circleId: invocation.teamId }),
  });

  yield* Match.value(invocation.kind).pipe(
    Match.when("Command", () =>
      session.capture("app_command_failed", {
        app_id: invocation.appId,
        command: invocation.name,
        reason: EXPIRY_REASON,
      }),
    ),
    Match.when("MessageAction", () =>
      session.capture("app_message_action_failed", {
        app_id: invocation.appId,
        install_kind: installAnalyticsKind(invocation.install.kind),
        action_id: invocation.name,
        host: actionHost(invocation),
        reason: EXPIRY_REASON,
      }),
    ),
    Match.exhaustive,
  );
});

const expireInvocation = Effect.fn("jobs.expireStuckAppInvocations.expire")(function* (
  invocation: StuckInvocation,
) {
  const expired = yield* failAppInvocation({
    invocationId: invocation.id,
    reason: EXPIRY_REASON,
    message: null,
  });

  yield* captureExpiry(invocation).pipe(Effect.when(() => expired && !isAppPreviewTry(invocation)));

  return expired;
});

export const ExpireStuckAppInvocations = implementJob(ExpireStuckAppInvocationsDefinition, {
  run: Effect.fn("jobs.expireStuckAppInvocations")(function* () {
    const db = yield* PrismaService;

    const now = yield* Clock.currentTimeMillis;
    const running = yield* db.appInvocation.findMany({
      where: {
        status: "Running",
        createdAt: { lt: new Date(now - Duration.toMillis(STUCK_RUNNING_AFTER)) },
      },
      select: STUCK_INVOCATION_SELECT,
      orderBy: { createdAt: "asc" },
      take: EXPIRY_PAGE_SIZE,
    });
    const deferred = yield* db.appInvocation.findMany({
      where: { status: "Deferred", expiresAt: { lt: new Date(now) } },
      select: STUCK_INVOCATION_SELECT,
      orderBy: { expiresAt: "asc" },
      take: EXPIRY_PAGE_SIZE,
    });

    const expiredRunning = yield* Effect.filter(running, expireInvocation, {
      concurrency: EXPIRY_CONCURRENCY,
    });
    const expiredDeferred = yield* Effect.filter(deferred, expireInvocation, {
      concurrency: EXPIRY_CONCURRENCY,
    });
    const counts = { running: expiredRunning.length, deferred: expiredDeferred.length };

    yield* Effect.annotateCurrentSpan(counts);
    yield* Effect.logInfo("Expired stuck app invocations", counts).pipe(
      Effect.when(() => counts.running + counts.deferred > 0),
    );
  }),
});

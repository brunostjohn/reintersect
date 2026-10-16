import type { AppDelivery } from "@reintersect/database/generatedClient";
import type { AppDeliveryContext, AppDeliveryResponse } from "@reintersect/effect/services";
import type { AppDeliveryAttempt, AppLaneHaltReason, AppLaneRow } from "#apps/delivery/types";
import { PrismaService } from "@reintersect/database";
import {
  APP_UNINSTALLED_EVENT,
  AppDeliverySendError,
  appDeliveryFailureCode,
  deliverAppLifecycle,
  loadAppDeliveryContext,
} from "@reintersect/effect/services";
import { Array, Clock, Duration, Effect, Either, Option, Schema } from "effect";
import { deadLetter, disableForGone, markDelivered, retryDelivery } from "#apps/delivery/outcomes";
import {
  APP_DELIVERY_ATTEMPT_LEASE,
  APP_DELIVERY_GONE_STATUS,
  APP_DELIVERY_LANE_BATCH,
  APP_LIFECYCLE_MAX_ATTEMPTS,
  AppLaneOutcome,
} from "#apps/delivery/types";

const CONTINUE = Option.none<AppLaneHaltReason>();

const currentDate = Effect.map(Clock.currentTimeMillis, (millis) => new Date(millis));

const staleAttemptBefore = (now: Date) =>
  new Date(now.getTime() - Duration.toMillis(APP_DELIVERY_ATTEMPT_LEASE));

const isLaneOpen = ({ install }: AppDeliveryContext) =>
  install.deliveryDisabledAt === null && install.status !== "Suspended";

const isSuccessStatus = (status: number) => status >= 200 && status < 300;

interface SettleResponseOptions {
  readonly row: AppLaneRow;
  readonly status: number;
  readonly attempt: AppDeliveryAttempt;
}

const settleResponse = Effect.fn("apps.delivery.lane.settle")(function* ({
  row,
  status,
  attempt,
}: SettleResponseOptions) {
  if (isSuccessStatus(status)) return yield* markDelivered(row, attempt);
  if (status === APP_DELIVERY_GONE_STATUS) return yield* disableForGone(row, attempt);

  return yield* retryDelivery({ row, code: "http_status", attempt });
});

interface StepRowOptions {
  readonly context: AppDeliveryContext;
  readonly delivery: AppDelivery;
}

const stepRow = Effect.fn("apps.delivery.lane.step")(function* ({
  context,
  delivery,
}: StepRowOptions) {
  const db = yield* PrismaService;

  const now = yield* currentDate;
  const row = { context, delivery, attempts: delivery.attempts, now };

  if (delivery.attempts >= APP_LIFECYCLE_MAX_ATTEMPTS)
    return yield* deadLetter({ row, code: "attempts_exhausted", attempt: Option.none() });
  if (context.app.archivedAt !== null)
    return yield* deadLetter({ row, code: "app_archived", attempt: Option.none() });
  if (context.install.status === "Revoked" && delivery.type !== APP_UNINSTALLED_EVENT)
    return yield* deadLetter({ row, code: "install_revoked", attempt: Option.none() });

  const claimed = yield* db.appDelivery.updateMany({
    where: {
      id: delivery.id,
      status: "Pending",
      OR: [{ attemptStartedAt: null }, { attemptStartedAt: { lt: staleAttemptBefore(now) } }],
    },
    data: { attemptStartedAt: now, attempts: { increment: 1 } },
  });

  if (claimed.count === 0) return CONTINUE;

  const attempted = { ...row, attempts: delivery.attempts + 1 };
  const sent: Either.Either<AppDeliveryResponse, AppDeliverySendError> = yield* deliverAppLifecycle(
    { context, delivery },
  ).pipe(
    Effect.map(Either.right),
    Effect.catchIf(Schema.is(AppDeliverySendError), (error) => Effect.succeed(Either.left(error))),
    Effect.withSpan("apps.delivery.attempt", {
      attributes: {
        deliveryId: delivery.id,
        installId: context.install.id,
        type: delivery.type,
        attempts: attempted.attempts,
        lagMs: now.getTime() - delivery.createdAt.getTime(),
      },
    }),
  );
  const finishedAt = yield* currentDate;
  const attempt = {
    responseStatus: Option.getOrNull(Option.map(Either.getRight(sent), ({ status }) => status)),
    latencyMs: finishedAt.getTime() - now.getTime(),
    finishedAt,
  };

  if (Either.isLeft(sent)) {
    return yield* retryDelivery({
      row: attempted,
      code: appDeliveryFailureCode(sent.left),
      attempt,
    });
  }

  return yield* settleResponse({ row: attempted, status: sent.right.status, attempt });
});

export const drainAppInstallLane = Effect.fn("apps.delivery.lane.drain")(function* (
  installId: string,
) {
  const db = yield* PrismaService;

  const now = yield* currentDate;
  const context = yield* loadAppDeliveryContext(installId).pipe(
    Effect.asSome,
    Effect.catchTag("AppDeliveryInstallUnavailableError", () => Effect.succeedNone),
  );

  yield* Effect.annotateCurrentSpan({ installId });

  if (Option.isNone(context) || !isLaneOpen(context.value)) {
    return AppLaneOutcome.halted({ processed: 0, reason: "inactive" });
  }

  const deliveries = yield* db.appDelivery.findMany({
    where: { installId, class: "Lifecycle", status: "Pending", nextAttemptAt: { lte: now } },
    orderBy: [{ nextAttemptAt: "asc" }, { id: "asc" }],
    take: APP_DELIVERY_LANE_BATCH,
  });

  yield* Effect.annotateCurrentSpan({ batchSize: deliveries.length });

  const progress = yield* Effect.iterate(
    { index: 0, halt: Option.none<AppLaneHaltReason>() },
    {
      while: ({ index, halt }) => Option.isNone(halt) && index < deliveries.length,
      body: ({ index }) =>
        stepRow({ context: context.value, delivery: Array.unsafeGet(deliveries, index) }).pipe(
          Effect.map((halt) => ({ index: index + 1, halt })),
        ),
    },
  );

  return Option.match(progress.halt, {
    onNone: () => AppLaneOutcome.drained({ processed: progress.index }),
    onSome: (reason) => AppLaneOutcome.halted({ processed: progress.index, reason }),
  });
});

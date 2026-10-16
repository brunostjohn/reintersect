import type { AppDeliveryContext, AppDeliveryFailureCode } from "@reintersect/effect/services";
import type {
  AppDeliveriesDisabledReason,
  AppDeliveryAttempt,
  AppLaneHaltReason,
  AppLaneRow,
} from "#apps/delivery/types";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService, installAnalyticsKind } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Duration, Effect, Metric, Option } from "effect";
import { nextLifecycleRetryDelay } from "#apps/delivery/retry";
import { APP_DELIVERY_DISABLE_AFTER, AppDeliveryNotices } from "#apps/delivery/types";

const deliveriesDead = Metric.counter("app_delivery_dead_total", { incremental: true });

const deliveriesDisabled = Metric.counter("app_delivery_install_disabled_total", {
  incremental: true,
});

const CONTINUE = Option.none<AppLaneHaltReason>();

const BOOKKEEPING_DEAD_CODES: ReadonlyArray<AppDeliveryFailureCode> = [
  "app_archived",
  "install_revoked",
];

const attemptFields = ({ responseStatus, latencyMs }: AppDeliveryAttempt) => ({
  responseStatus,
  latencyMs,
});

const ownerSession = Effect.fn("apps.delivery.ownerSession")(function* ({
  app,
}: AppDeliveryContext) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  const owner = yield* Effect.transposeMapOption(Option.fromNullable(app.ownerMemberId), (id) =>
    db.member.findUnique({
      where: { id },
      select: { id: true, userId: true, organizationId: true },
    }),
  ).pipe(Effect.map(Option.flatMap(Option.fromNullable)));

  return Option.map(owner, (member) =>
    analytics.forSubject({
      memberId: member.id,
      userId: member.userId,
      orgId: member.organizationId,
    }),
  );
});

const announceDisabled = Effect.fn("apps.delivery.announceDisabled")(function* (
  { context, now }: AppLaneRow,
  reason: AppDeliveriesDisabledReason,
) {
  const notices = yield* AppDeliveryNotices;

  yield* Metric.increment(Metric.tagged(deliveriesDisabled, "reason", reason));
  yield* Effect.logWarning("app deliveries disabled", { installId: context.install.id, reason });
  yield* notices.deliveriesDisabled({ installId: context.install.id, reason, disabledAt: now });
  yield* ownerSession(context).pipe(
    Effect.flatMap((session) =>
      Effect.transposeMapOption(session, (owner) =>
        owner.capture("app_install_deliveries_disabled", {
          $insert_id: `app-deliveries-disabled-${context.install.id}-${now.getTime()}`,
          app_id: context.app.id,
          install_id: context.install.id,
          install_kind: installAnalyticsKind(context.install.kind),
          reason,
        }),
      ),
    ),
    logAndIgnoreFailure({
      label: "Could not capture disabled app deliveries",
      context: { installId: context.install.id },
    }),
  );
});

export const markDelivered = Effect.fn("apps.delivery.delivered")(function* (
  { context, delivery }: AppLaneRow,
  attempt: AppDeliveryAttempt,
) {
  const db = yield* PrismaService;

  yield* db.appDelivery.updateMany({
    where: { id: delivery.id, status: "Pending" },
    data: {
      status: "Delivered",
      deliveredAt: attempt.finishedAt,
      attemptStartedAt: null,
      lastError: null,
      ...attemptFields(attempt),
    },
  });
  yield* db.appInstall.updateMany({
    where: { id: context.install.id, deliveryFailingSince: { not: null } },
    data: { deliveryFailingSince: null },
  });

  return CONTINUE;
});

interface DeadLetterOptions {
  readonly row: AppLaneRow;
  readonly code: AppDeliveryFailureCode;
  readonly attempt: Option.Option<AppDeliveryAttempt>;
}

export const deadLetter = Effect.fn("apps.delivery.dead")(function* ({
  row,
  code,
  attempt,
}: DeadLetterOptions) {
  const db = yield* PrismaService;

  const { context, delivery } = row;
  const { count } = yield* db.appDelivery.updateMany({
    where: { id: delivery.id, status: "Pending" },
    data: {
      status: "Dead",
      attemptStartedAt: null,
      lastError: code,
      ...Option.match(attempt, { onNone: () => ({}), onSome: attemptFields }),
    },
  });

  if (count === 0) return CONTINUE;

  yield* Metric.increment(Metric.tagged(deliveriesDead, "reason", code));
  yield* Effect.logWarning("app delivery dead", {
    deliveryId: delivery.id,
    installId: context.install.id,
    code,
  });
  yield* ownerSession(context).pipe(
    Effect.flatMap((session) =>
      Effect.transposeMapOption(session, (owner) =>
        owner.capture("app_delivery_dead_lettered", {
          $insert_id: `app-delivery-dead-${delivery.id}`,
          app_id: context.app.id,
          install_id: context.install.id,
          event_type: delivery.type,
          reason: code,
          attempts: row.attempts,
        }),
      ),
    ),
    logAndIgnoreFailure({
      label: "Could not capture the dead-lettered app delivery",
      context: { deliveryId: delivery.id },
    }),
    Effect.unless(() => Array.contains(BOOKKEEPING_DEAD_CODES, code)),
  );

  return CONTINUE;
});

const recordInstallFailure = Effect.fn("apps.delivery.installFailing")(function* (row: AppLaneRow) {
  const db = yield* PrismaService;

  const { context, now } = row;
  const sustainedSince = new Date(now.getTime() - Duration.toMillis(APP_DELIVERY_DISABLE_AFTER));

  yield* db.appInstall.updateMany({
    where: { id: context.install.id, deliveryFailingSince: null },
    data: { deliveryFailingSince: now },
  });
  const { count } = yield* db.appInstall.updateMany({
    where: {
      id: context.install.id,
      deliveryDisabledAt: null,
      deliveryFailingSince: { lte: sustainedSince },
    },
    data: { deliveryDisabledAt: now },
  });

  yield* Effect.when(announceDisabled(row, "sustained_failure"), () => count > 0);

  return count > 0;
});

interface RetryDeliveryOptions {
  readonly row: AppLaneRow;
  readonly code: AppDeliveryFailureCode;
  readonly attempt: AppDeliveryAttempt;
}

export const retryDelivery = Effect.fn("apps.delivery.retry")(function* ({
  row,
  code,
  attempt,
}: RetryDeliveryOptions) {
  const db = yield* PrismaService;

  const delay = yield* nextLifecycleRetryDelay(row.attempts);
  const disabled = yield* recordInstallFailure(row);
  const halt = Option.some<AppLaneHaltReason>(disabled ? "disabled" : "retryable");

  if (Option.isNone(delay)) {
    yield* deadLetter({ row, code, attempt: Option.some(attempt) });
    return halt;
  }

  yield* db.appDelivery.updateMany({
    where: { id: row.delivery.id, status: "Pending" },
    data: {
      attemptStartedAt: null,
      nextAttemptAt: new Date(attempt.finishedAt.getTime() + Duration.toMillis(delay.value)),
      lastError: code,
      ...attemptFields(attempt),
    },
  });

  return halt;
});

export const disableForGone = Effect.fn("apps.delivery.gone")(function* (
  row: AppLaneRow,
  attempt: AppDeliveryAttempt,
) {
  const db = yield* PrismaService;

  yield* deadLetter({ row, code: "gone", attempt: Option.some(attempt) });

  const { count } = yield* db.appInstall.updateMany({
    where: { id: row.context.install.id, deliveryDisabledAt: null },
    data: { deliveryDisabledAt: row.now },
  });

  yield* Effect.when(announceDisabled(row, "gone"), () => count > 0);

  return Option.some<AppLaneHaltReason>("disabled");
});

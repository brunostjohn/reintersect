import type { AppDeliveryClass, AppDeliveryStatus } from "@reintersect/database/generatedClient";
import type { AppDeliveryPayload, ListAppDeliveriesPayload } from "./activitySchemas";
import { PrismaService } from "@reintersect/database";
import { replayAppDelivery, resumeAppInstallDeliveries } from "@reintersect/effect/services";
import { Array, Effect, Option, Schema } from "effect";
import { dbFailure, loadManagedApp } from "./access";
import { APP_DELIVERIES_PAGE_SIZE, AppDeliveryFailureSchema } from "./activitySchemas";
import { AppDeliveryNotFoundError, AppDeliveryNotReplayableError } from "./errors";

const DELIVERY_SELECT = {
  id: true,
  class: true,
  type: true,
  status: true,
  attempts: true,
  lastError: true,
  responseStatus: true,
  latencyMs: true,
  installId: true,
  versionId: true,
  createdAt: true,
  deliveredAt: true,
  nextAttemptAt: true,
} as const;

const STATUS_FROM_WIRE = {
  pending: "Pending",
  delivered: "Delivered",
  failed: "Failed",
  dead: "Dead",
} as const satisfies Record<string, AppDeliveryStatus>;

const STATUS_TO_WIRE = {
  Pending: "pending",
  Delivered: "delivered",
  Failed: "failed",
  Dead: "dead",
} as const satisfies Record<AppDeliveryStatus, string>;

const CLASS_TO_WIRE = {
  Interactive: "interactive",
  Lifecycle: "lifecycle",
} as const satisfies Record<AppDeliveryClass, string>;

const decodeFailure = Schema.decodeUnknownOption(AppDeliveryFailureSchema);

interface AppDeliveryRow {
  readonly id: string;
  readonly class: AppDeliveryClass;
  readonly type: string;
  readonly status: AppDeliveryStatus;
  readonly attempts: number;
  readonly lastError: string | null;
  readonly responseStatus: number | null;
  readonly latencyMs: number | null;
  readonly installId: string | null;
  readonly versionId: string;
  readonly createdAt: Date;
  readonly deliveredAt: Date | null;
  readonly nextAttemptAt: Date;
}

const pausedInstallsOf = (appId: string) => ({
  appId,
  deliveryDisabledAt: { not: null },
  status: { not: "Revoked" as const },
});

const toAppDelivery = (row: AppDeliveryRow) => ({
  id: row.id,
  class: CLASS_TO_WIRE[row.class],
  type: row.type,
  status: STATUS_TO_WIRE[row.status],
  attempts: row.attempts,
  failure: Option.getOrNull(Option.flatMap(Option.fromNullable(row.lastError), decodeFailure)),
  responseStatus: row.responseStatus,
  latencyMs: row.latencyMs,
  installId: row.installId,
  versionId: row.versionId,
  createdAt: row.createdAt,
  deliveredAt: row.deliveredAt,
  nextAttemptAt: row.status === "Pending" ? row.nextAttemptAt : null,
});

const loadAppDelivery = Effect.fn("apps.loadDelivery")(function* ({
  appId,
  deliveryId,
}: typeof AppDeliveryPayload.Type) {
  const db = yield* PrismaService;

  return yield* db.appDelivery
    .findFirst({ where: { id: deliveryId, appId }, select: DELIVERY_SELECT })
    .pipe(
      Effect.mapError(dbFailure("Failed to load the delivery")),
      Effect.andThen(Option.fromNullable),
      Effect.catchTag("NoSuchElementException", () =>
        Effect.fail(new AppDeliveryNotFoundError({ deliveryId })),
      ),
    );
});

export const listAppDeliveries = Effect.fn("apps.listDeliveries")(function* ({
  appId,
  status,
  cursor,
}: typeof ListAppDeliveriesPayload.Type) {
  const db = yield* PrismaService;

  yield* loadManagedApp({ appId, allowArchived: true });

  const after = yield* Effect.transposeMapOption(Option.fromNullable(cursor), (deliveryId) =>
    loadAppDelivery({ appId, deliveryId }),
  );
  const rows = yield* db.appDelivery
    .findMany({
      where: {
        appId,
        ...(status === undefined ? {} : { status: STATUS_FROM_WIRE[status] }),
        ...Option.match(after, {
          onNone: () => ({}),
          onSome: ({ id, createdAt }) => ({
            OR: [{ createdAt: { lt: createdAt } }, { createdAt, id: { lt: id } }],
          }),
        }),
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: APP_DELIVERIES_PAGE_SIZE + 1,
      select: DELIVERY_SELECT,
    })
    .pipe(Effect.mapError(dbFailure("Failed to list deliveries")));
  const pausedInstalls = yield* db.appInstall
    .count({ where: pausedInstallsOf(appId) })
    .pipe(Effect.mapError(dbFailure("Failed to count paused installs")));

  const page = Array.take(rows, APP_DELIVERIES_PAGE_SIZE);

  return {
    deliveries: Array.map(page, toAppDelivery),
    nextCursor:
      rows.length > APP_DELIVERIES_PAGE_SIZE
        ? Option.getOrNull(Option.map(Array.last(page), ({ id }) => id))
        : null,
    pausedInstalls,
  };
});

export const replayDelivery = Effect.fn("apps.replayDelivery")(function* (
  payload: typeof AppDeliveryPayload.Type,
) {
  yield* loadManagedApp({ appId: payload.appId });

  const delivery = yield* loadAppDelivery(payload);

  if (delivery.class !== "Lifecycle" || delivery.status !== "Dead") {
    return yield* new AppDeliveryNotReplayableError({ deliveryId: delivery.id });
  }

  const replayed = yield* replayAppDelivery(delivery.id).pipe(
    Effect.mapError(dbFailure("Failed to replay the delivery")),
  );

  if (!replayed) return yield* new AppDeliveryNotReplayableError({ deliveryId: delivery.id });

  return toAppDelivery(yield* loadAppDelivery(payload));
});

export const resumeAppDeliveries = Effect.fn("apps.resumeDeliveries")(function* (appId: string) {
  const db = yield* PrismaService;

  yield* loadManagedApp({ appId });

  const paused = yield* db.appInstall
    .findMany({ where: pausedInstallsOf(appId), select: { id: true } })
    .pipe(Effect.mapError(dbFailure("Failed to load paused installs")));
  const resumed = yield* Effect.forEach(paused, ({ id }) => resumeAppInstallDeliveries(id)).pipe(
    Effect.mapError(dbFailure("Failed to resume deliveries")),
  );

  return { resumed: Array.filter(resumed, Boolean).length };
});

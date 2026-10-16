import type { DeliverAppLifecycleOptions, EnqueueAppLifecycleOptions } from "./types";
import { ReintersectAppJsonObjectSchema } from "@reintersect/api/apps";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Clock, Effect, Option, Schema } from "effect";
import { APP_LIFECYCLE_TIMEOUT } from "./constants";
import { AppDeliveryInstallUnavailableError } from "./errors";
import { AppLifecycleEventSchema } from "./schemas";
import { AppDeliveryTransport } from "./transport";

const currentDate = Effect.map(Clock.currentTimeMillis, (millis) => new Date(millis));

export const enqueueAppLifecycleDelivery = Effect.fn("appDelivery.enqueueLifecycle")(function* ({
  installId,
  event,
}: EnqueueAppLifecycleOptions) {
  const db = yield* PrismaService;

  const install = yield* db.appInstall
    .findUnique({ where: { id: installId }, select: { appId: true, versionId: true } })
    .pipe(
      Effect.flatMap(Effect.fromNullable),
      Effect.catchTag("NoSuchElementException", () =>
        Effect.fail(new AppDeliveryInstallUnavailableError({ installId, reason: "NotFound" })),
      ),
    );
  const payload = yield* Schema.encode(AppLifecycleEventSchema)(event).pipe(
    Effect.flatMap(({ data }) => Schema.decodeUnknown(ReintersectAppJsonObjectSchema)(data)),
    Effect.orDie,
  );
  const now = yield* currentDate;

  return yield* db.appDelivery.create({
    data: {
      appId: install.appId,
      installId,
      versionId: install.versionId,
      class: "Lifecycle",
      type: event.type,
      payload,
      nextAttemptAt: now,
    },
    select: { id: true },
  });
});

export const replayAppDelivery = Effect.fn("appDelivery.replay")(function* (deliveryId: string) {
  const db = yield* PrismaService;

  const now = yield* currentDate;
  const { count } = yield* db.appDelivery.updateMany({
    where: { id: deliveryId, class: "Lifecycle", status: "Dead", payload: { not: Prisma.DbNull } },
    data: {
      status: "Pending",
      attempts: 0,
      nextAttemptAt: now,
      attemptStartedAt: null,
      lastError: null,
      responseStatus: null,
      latencyMs: null,
    },
  });

  return count > 0;
});

export const resumeAppInstallDeliveries = Effect.fn("appDelivery.resumeInstall")(function* (
  installId: string,
) {
  const db = yield* PrismaService;

  const { count } = yield* db.appInstall.updateMany({
    where: { id: installId, deliveryDisabledAt: { not: null } },
    data: { deliveryDisabledAt: null, deliveryFailingSince: null },
  });

  return count > 0;
});

export const deliverAppLifecycle = Effect.fn("appDelivery.deliverLifecycle")(function* ({
  context,
  delivery,
}: DeliverAppLifecycleOptions) {
  const transport = yield* AppDeliveryTransport;

  const body = yield* transport.body({
    context,
    deliveryId: delivery.id,
    type: delivery.type,
    data: delivery.payload,
    occurredAt: delivery.createdAt,
    actor: Option.none(),
  });

  return yield* transport.send({
    context,
    deliveryId: delivery.id,
    deliveryClass: "lifecycle",
    body,
    timeout: APP_LIFECYCLE_TIMEOUT,
  });
});

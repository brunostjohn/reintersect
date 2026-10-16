import type { AppDeliveriesDisabledNotice } from "#apps/delivery/types";
import { PrismaService } from "@reintersect/database";
import { AppDeliveryTransport } from "@reintersect/effect/services";
import { createAllDbsLayer, seedApp, seedAppInstall } from "@reintersect/zero/test";
import { Array, Context, Effect, Layer, Ref } from "effect";
import { AppDeliveryNotices } from "#apps/delivery/types";

export type ScriptedReply = ReturnType<AppDeliveryTransport["send"]>;

class RecordedAttempts extends Context.Tag("@reintersect/background-jobs/apps/RecordedAttempts")<
  RecordedAttempts,
  Ref.Ref<ReadonlyArray<string>>
>() {}

class RecordedNotices extends Context.Tag("@reintersect/background-jobs/apps/RecordedNotices")<
  RecordedNotices,
  Ref.Ref<ReadonlyArray<AppDeliveriesDisabledNotice>>
>() {}

export const replyWith = (status: number): ScriptedReply => Effect.succeed({ status, body: "" });

const scriptedTransport = (script: (type: string) => ScriptedReply) =>
  Layer.effect(
    AppDeliveryTransport,
    Effect.gen(function* () {
      const attempts = yield* RecordedAttempts;

      return AppDeliveryTransport.make({
        body: ({ deliveryId, type }) => Effect.succeed(JSON.stringify({ id: deliveryId, type })),
        send: ({ deliveryId, body }) =>
          Ref.update(attempts, Array.append(deliveryId)).pipe(
            Effect.zipRight(script(JSON.parse(body).type)),
          ),
      });
    }),
  );

const recordingNotices = Layer.effect(
  AppDeliveryNotices,
  Effect.map(RecordedNotices, (recorded) => ({
    deliveriesDisabled: (notice: AppDeliveriesDisabledNotice) =>
      Ref.update(recorded, Array.append(notice)),
  })),
);

export const appDeliveryTestLayer = (script: (type: string) => ScriptedReply) =>
  Layer.merge(scriptedTransport(script), recordingNotices).pipe(
    Layer.provideMerge(
      Layer.merge(
        Layer.effect(RecordedAttempts, Ref.make<ReadonlyArray<string>>([])),
        Layer.effect(RecordedNotices, Ref.make<ReadonlyArray<AppDeliveriesDisabledNotice>>([])),
      ),
    ),
    Layer.provideMerge(createAllDbsLayer({ seed: true })),
  );

interface SeedDeliveryInstallOptions {
  readonly status?: "Active" | "Suspended" | "Revoked";
  readonly archivedAt?: Date;
}

export const seedDeliveryInstall = Effect.fn("test.seedDeliveryInstall")(function* ({
  status,
  archivedAt,
}: SeedDeliveryInstallOptions = {}) {
  const { appId, versionId } = yield* seedApp({ archivedAt });
  const installId = yield* seedAppInstall({ appId, versionId, status });

  return { appId, versionId, installId };
});

export interface SeededInstall {
  readonly appId: string;
  readonly versionId: string;
  readonly installId: string;
}

interface InsertDeliveryOptions {
  readonly install: SeededInstall;
  readonly type: string;
  readonly nextAttemptAt: Date;
  readonly attempts?: number;
  readonly attemptStartedAt?: Date;
}

export const insertDelivery = Effect.fn("test.insertDelivery")(function* ({
  install,
  type,
  nextAttemptAt,
  attempts,
  attemptStartedAt,
}: InsertDeliveryOptions) {
  const db = yield* PrismaService;

  const { id } = yield* db.appDelivery.create({
    data: {
      appId: install.appId,
      installId: install.installId,
      versionId: install.versionId,
      class: "Lifecycle",
      type,
      payload: {},
      nextAttemptAt,
      attempts,
      attemptStartedAt,
    },
    select: { id: true },
  });

  return id;
});

export const deliveryRow = (id: string) =>
  Effect.flatMap(PrismaService, (db) => db.appDelivery.findUniqueOrThrow({ where: { id } }));

export const installRow = (id: string) =>
  Effect.flatMap(PrismaService, (db) => db.appInstall.findUniqueOrThrow({ where: { id } }));

export const recordedAttempts = Effect.flatMap(RecordedAttempts, Ref.get);

export const recordedNotices = Effect.flatMap(RecordedNotices, Ref.get);

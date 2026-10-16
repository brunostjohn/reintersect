import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  enqueueAppLifecycleDelivery,
  replayAppDelivery,
  resumeAppInstallDeliveries,
} from "@reintersect/effect/services";
import { Effect, TestClock } from "effect";
import {
  appDeliveryTestLayer,
  deliveryRow,
  installRow,
  replyWith,
  seedDeliveryInstall,
} from "#apps/delivery/testFixtures";

const NOW = Date.parse("2026-10-04T12:00:00.000Z");

const testLayer = appDeliveryTestLayer(() => replyWith(204));

describe("app lifecycle outbox", () => {
  it.effect("enqueues an encoded event against the install's current version", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      const install = yield* seedDeliveryInstall();

      const { id } = yield* enqueueAppLifecycleDelivery({
        installId: install.installId,
        event: { type: "app.uninstalled", data: { reason: "revoked" } },
      });
      const missing = yield* enqueueAppLifecycleDelivery({
        installId: "missing-install",
        event: { type: "app.uninstalled", data: { reason: "uninstalled" } },
      }).pipe(Effect.flip);

      expect(yield* deliveryRow(id)).toMatchObject({
        appId: install.appId,
        installId: install.installId,
        versionId: install.versionId,
        class: "Lifecycle",
        type: "app.uninstalled",
        payload: { reason: "revoked" },
        status: "Pending",
        attempts: 0,
        nextAttemptAt: new Date(NOW),
      });
      expect(missing).toMatchObject({
        _tag: "AppDeliveryInstallUnavailableError",
        reason: "NotFound",
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("replays only dead rows and resumes only disabled installs", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* TestClock.setTime(NOW);

      const install = yield* seedDeliveryInstall();
      const { id } = yield* enqueueAppLifecycleDelivery({
        installId: install.installId,
        event: { type: "app.uninstalled", data: { reason: "revoked" } },
      });

      const replayedPending = yield* replayAppDelivery(id);

      yield* db.appDelivery.update({
        where: { id },
        data: { status: "Dead", attempts: 20, lastError: "gone", responseStatus: 410 },
      });

      const replayedDead = yield* replayAppDelivery(id);
      const resumedActive = yield* resumeAppInstallDeliveries(install.installId);

      yield* db.appInstall.update({
        where: { id: install.installId },
        data: { deliveryDisabledAt: new Date(NOW), deliveryFailingSince: new Date(NOW) },
      });

      const resumedDisabled = yield* resumeAppInstallDeliveries(install.installId);

      expect([replayedPending, replayedDead, resumedActive, resumedDisabled]).toEqual([
        false,
        true,
        false,
        true,
      ]);
      expect(yield* deliveryRow(id)).toMatchObject({
        status: "Pending",
        attempts: 0,
        lastError: null,
        responseStatus: null,
      });
      expect(yield* installRow(install.installId)).toMatchObject({
        deliveryDisabledAt: null,
        deliveryFailingSince: null,
      });
    }).pipe(Effect.provide(testLayer)),
  );
});

import type { ScriptedReply } from "#apps/delivery/testFixtures";
import { describe, expect, it } from "@effect/vitest";
import { BRUNO_USER_ID, PrismaService } from "@reintersect/database";
import { AppDeliveryUnreachableError, loadAppDeliveryContext } from "@reintersect/effect/services";
import { PosthogTest } from "@reintersect/effect/test";
import { Array, Duration, Effect, FiberMap, Match, TestClock } from "effect";
import { startReadyAppLanes } from "#apps/delivery/drain";
import { drainAppInstallLane } from "#apps/delivery/lane";
import { disableForGone } from "#apps/delivery/outcomes";
import {
  appDeliveryTestLayer,
  deliveryRow,
  insertDelivery,
  installRow,
  recordedAttempts,
  recordedNotices,
  replyWith,
  seedDeliveryInstall,
} from "#apps/delivery/testFixtures";
import {
  APP_DELIVERY_ATTEMPT_LEASE,
  APP_DELIVERY_DISABLE_AFTER,
  APP_LIFECYCLE_MAX_ATTEMPTS,
  AppLaneOutcome,
} from "#apps/delivery/types";

const NOW = Date.parse("2026-10-04T12:00:00.000Z");
const MINUTE_MS = 60_000;

const at = (offsetMs: number) => new Date(NOW + offsetMs);

const script = (type: string): ScriptedReply =>
  Match.value(type).pipe(
    Match.when("post.created", () => replyWith(500)),
    Match.when("block.created", () => replyWith(410)),
    Match.when("reply.created", () => Effect.fail(new AppDeliveryUnreachableError())),
    Match.orElse(() => replyWith(204)),
  );

const testLayer = appDeliveryTestLayer(script);

const setup = Effect.gen(function* () {
  yield* TestClock.setTime(NOW);

  return yield* seedDeliveryInstall();
});

const capturedNamed = (name: string) =>
  Effect.gen(function* () {
    const posthog = yield* PosthogTest;

    const events = yield* posthog.getCapturedEvents;

    return Array.filter(events, ({ event }) => event === name);
  });

const deadLettered = capturedNamed("app_delivery_dead_lettered");

const deliveriesDisabled = capturedNamed("app_install_deliveries_disabled");

describe("drainAppInstallLane", () => {
  it.effect("delivers due rows and leaves rows that are not due yet", () =>
    Effect.gen(function* () {
      const install = yield* setup;
      const due = yield* insertDelivery({
        install,
        type: "decision.published",
        nextAttemptAt: at(-1),
      });
      const later = yield* insertDelivery({
        install,
        type: "decision.updated",
        nextAttemptAt: at(MINUTE_MS),
      });

      const outcome = yield* drainAppInstallLane(install.installId);

      expect(outcome).toEqual(AppLaneOutcome.drained({ processed: 1 }));
      expect(yield* deliveryRow(due)).toMatchObject({
        status: "Delivered",
        attempts: 1,
        responseStatus: 204,
        attemptStartedAt: null,
        lastError: null,
        deliveredAt: at(0),
      });
      expect(yield* deliveryRow(later)).toMatchObject({ status: "Pending", attempts: 0 });
      expect(yield* recordedAttempts).toEqual([due]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("backs a failed attempt off with jitter, marks the install failing and halts", () =>
    Effect.gen(function* () {
      const install = yield* setup;
      const failing = yield* insertDelivery({
        install,
        type: "post.created",
        nextAttemptAt: at(-2),
      });
      const queued = yield* insertDelivery({
        install,
        type: "decision.published",
        nextAttemptAt: at(-1),
      });

      const outcome = yield* drainAppInstallLane(install.installId);
      const row = yield* deliveryRow(failing);
      const delayMs = row.nextAttemptAt.getTime() - NOW;

      expect(outcome).toEqual(AppLaneOutcome.halted({ processed: 1, reason: "retryable" }));
      expect(row).toMatchObject({
        status: "Pending",
        attempts: 1,
        lastError: "http_status",
        responseStatus: 500,
        attemptStartedAt: null,
      });
      expect(delayMs).toBeGreaterThanOrEqual(0.8 * MINUTE_MS);
      expect(delayMs).toBeLessThanOrEqual(1.2 * MINUTE_MS);
      expect(yield* deliveryRow(queued)).toMatchObject({ status: "Pending", attempts: 0 });
      expect((yield* installRow(install.installId)).deliveryFailingSince).toEqual(at(0));
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("records transport failures by category", () =>
    Effect.gen(function* () {
      const install = yield* setup;
      const unreachable = yield* insertDelivery({
        install,
        type: "reply.created",
        nextAttemptAt: at(-1),
      });

      yield* drainAppInstallLane(install.installId);

      expect(yield* deliveryRow(unreachable)).toMatchObject({
        status: "Pending",
        lastError: "unreachable",
        responseStatus: null,
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("dead-letters on 410, disables the install and emails its owner once", () =>
    Effect.gen(function* () {
      const install = yield* setup;
      const gone = yield* insertDelivery({ install, type: "block.created", nextAttemptAt: at(-2) });
      const queued = yield* insertDelivery({
        install,
        type: "decision.published",
        nextAttemptAt: at(-1),
      });

      const first = yield* drainAppInstallLane(install.installId);
      const second = yield* drainAppInstallLane(install.installId);

      expect(first).toEqual(AppLaneOutcome.halted({ processed: 1, reason: "disabled" }));
      expect(second).toEqual(AppLaneOutcome.halted({ processed: 0, reason: "inactive" }));
      expect(yield* deliveryRow(gone)).toMatchObject({
        status: "Dead",
        lastError: "gone",
        responseStatus: 410,
      });
      expect(yield* deliveryRow(queued)).toMatchObject({ status: "Pending", attempts: 0 });
      expect((yield* installRow(install.installId)).deliveryDisabledAt).toEqual(at(0));
      expect(yield* recordedNotices).toEqual([
        { installId: install.installId, reason: "gone", disabledAt: at(0) },
      ]);
      expect(yield* deadLettered).toEqual([
        expect.objectContaining({
          distinctId: expect.any(String),
          properties: expect.objectContaining({
            app_id: install.appId,
            install_id: install.installId,
            event_type: "block.created",
            reason: "gone",
            attempts: 1,
          }),
        }),
      ]);
      expect(yield* deliveriesDisabled).toEqual([
        expect.objectContaining({
          distinctId: BRUNO_USER_ID,
          properties: expect.objectContaining({
            $insert_id: `app-deliveries-disabled-${install.installId}-${NOW}`,
            app_id: install.appId,
            install_id: install.installId,
            install_kind: "workspace",
            reason: "gone",
          }),
        }),
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("captures neither outcome again when a stale worker settles the same 410", () =>
    Effect.gen(function* () {
      const install = yield* setup;
      const gone = yield* insertDelivery({ install, type: "block.created", nextAttemptAt: at(-1) });
      const context = yield* loadAppDeliveryContext(install.installId);
      const delivery = yield* deliveryRow(gone);
      const row = { context, delivery, attempts: 1, now: at(0) };
      const attempt = { responseStatus: 410, latencyMs: 5, finishedAt: at(0) };

      yield* disableForGone(row, attempt);
      yield* disableForGone(row, attempt);

      expect(yield* deadLettered).toHaveLength(1);
      expect(yield* deliveriesDisabled).toHaveLength(1);
      expect(yield* recordedNotices).toHaveLength(1);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps the delivery outcome when analytics capture fails", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      const install = yield* setup;
      const gone = yield* insertDelivery({ install, type: "block.created", nextAttemptAt: at(-1) });

      yield* posthog.failCaptures;
      yield* drainAppInstallLane(install.installId);

      expect(yield* deliveryRow(gone)).toMatchObject({ status: "Dead", lastError: "gone" });
      expect((yield* installRow(install.installId)).deliveryDisabledAt).toEqual(at(0));
      expect(yield* recordedNotices).toHaveLength(1);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("disables an install after three days of sustained failure", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const install = yield* setup;
      const failing = yield* insertDelivery({
        install,
        type: "post.created",
        nextAttemptAt: at(-1),
      });

      yield* db.appInstall.update({
        where: { id: install.installId },
        data: { deliveryFailingSince: at(-Duration.toMillis(APP_DELIVERY_DISABLE_AFTER) - 1) },
      });

      const outcome = yield* drainAppInstallLane(install.installId);

      expect(outcome).toEqual(AppLaneOutcome.halted({ processed: 1, reason: "disabled" }));
      expect(yield* deliveryRow(failing)).toMatchObject({ status: "Pending", attempts: 1 });
      expect((yield* installRow(install.installId)).deliveryDisabledAt).toEqual(at(0));
      expect(yield* recordedNotices).toEqual([
        { installId: install.installId, reason: "sustained_failure", disabledAt: at(0) },
      ]);
      expect(yield* deliveriesDisabled).toEqual([
        expect.objectContaining({
          properties: expect.objectContaining({
            install_id: install.installId,
            install_kind: "workspace",
            reason: "sustained_failure",
          }),
        }),
      ]);
      expect(yield* deadLettered).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("dead-letters a row once its retry budget is spent", () =>
    Effect.gen(function* () {
      const install = yield* setup;
      const spent = yield* insertDelivery({
        install,
        type: "post.created",
        nextAttemptAt: at(-1),
        attempts: APP_LIFECYCLE_MAX_ATTEMPTS - 1,
      });

      yield* drainAppInstallLane(install.installId);

      expect(yield* deliveryRow(spent)).toMatchObject({
        status: "Dead",
        attempts: APP_LIFECYCLE_MAX_ATTEMPTS,
        lastError: "http_status",
      });
      expect(yield* deadLettered).toEqual([
        expect.objectContaining({
          properties: expect.objectContaining({
            reason: "http_status",
            attempts: APP_LIFECYCLE_MAX_ATTEMPTS,
          }),
        }),
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("drops events for revoked installs except the uninstall notice", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      const install = yield* seedDeliveryInstall({ status: "Revoked" });
      const event = yield* insertDelivery({ install, type: "post.created", nextAttemptAt: at(-2) });
      const uninstalled = yield* insertDelivery({
        install,
        type: "app.uninstalled",
        nextAttemptAt: at(-1),
      });

      yield* drainAppInstallLane(install.installId);

      expect(yield* deliveryRow(event)).toMatchObject({
        status: "Dead",
        attempts: 0,
        lastError: "install_revoked",
      });
      expect(yield* deliveryRow(uninstalled)).toMatchObject({ status: "Delivered" });
      expect(yield* recordedAttempts).toEqual([uninstalled]);
      expect(yield* deadLettered).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("drops events for archived apps without a failure event", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      const install = yield* seedDeliveryInstall({ archivedAt: at(-MINUTE_MS) });
      const event = yield* insertDelivery({ install, type: "post.created", nextAttemptAt: at(-1) });

      yield* drainAppInstallLane(install.installId);

      expect(yield* deliveryRow(event)).toMatchObject({
        status: "Dead",
        attempts: 0,
        lastError: "app_archived",
      });
      expect(yield* recordedAttempts).toEqual([]);
      expect(yield* deadLettered).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("leaves a row another worker holds and reclaims a stale claim", () =>
    Effect.gen(function* () {
      const install = yield* setup;
      const lease = Duration.toMillis(APP_DELIVERY_ATTEMPT_LEASE);
      const held = yield* insertDelivery({
        install,
        type: "decision.published",
        nextAttemptAt: at(-2),
        attempts: 1,
        attemptStartedAt: at(-lease / 2),
      });
      const stale = yield* insertDelivery({
        install,
        type: "decision.updated",
        nextAttemptAt: at(-1),
        attempts: 1,
        attemptStartedAt: at(-lease - 1),
      });

      yield* drainAppInstallLane(install.installId);

      expect(yield* deliveryRow(held)).toMatchObject({ status: "Pending", attempts: 1 });
      expect(yield* deliveryRow(stale)).toMatchObject({ status: "Delivered", attempts: 2 });
      expect(yield* recordedAttempts).toEqual([stale]);
    }).pipe(Effect.provide(testLayer)),
  );
});

describe("startReadyAppLanes", () => {
  it.effect("drains installs with due rows and skips suspended or disabled installs", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const active = yield* setup;
      const suspended = yield* seedDeliveryInstall({ status: "Suspended" });
      const disabled = yield* seedDeliveryInstall();
      const activeRow = yield* insertDelivery({
        install: active,
        type: "decision.published",
        nextAttemptAt: at(-1),
      });

      yield* insertDelivery({
        install: suspended,
        type: "decision.published",
        nextAttemptAt: at(-1),
      });
      yield* insertDelivery({
        install: disabled,
        type: "decision.published",
        nextAttemptAt: at(-1),
      });
      yield* db.appInstall.update({
        where: { id: disabled.installId },
        data: { deliveryDisabledAt: at(-1) },
      });

      yield* Effect.scoped(
        Effect.gen(function* () {
          const lanes = yield* FiberMap.make<string, void, never>();
          const permits = yield* Effect.makeSemaphore(2);

          yield* startReadyAppLanes({ lanes, permits });
          yield* FiberMap.awaitEmpty(lanes);
        }),
      );

      expect(yield* recordedAttempts).toEqual([activeRow]);
    }).pipe(Effect.provide(testLayer)),
  );
});

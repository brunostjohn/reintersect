import type { Prisma } from "@reintersect/database/generatedClient";
import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { claimAppInvocation } from "@reintersect/effect/services";
import { PosthogTest } from "@reintersect/effect/test";
import { createAllDbsLayer, seedApp, seedAppInstall } from "@reintersect/zero/test";
import { Array, Duration, Effect, Option, TestClock } from "effect";
import { ExpireStuckAppInvocations } from "./expireStuckAppInvocations";

const NOW = Date.UTC(2026, 9, 15, 12);

const PAGE_SIZE = 200;

const STALE_RUNNING = Duration.seconds(91);

const FRESH_RUNNING = Duration.seconds(89);

const ago = (offset: Duration.DurationInput) => new Date(NOW - Duration.toMillis(offset));

const ahead = (offset: Duration.DurationInput) => new Date(NOW + Duration.toMillis(offset));

const sweep = ExpireStuckAppInvocations.run({}, Option.none());

interface SeededInstall {
  readonly appId: string;
  readonly installId: string;
}

const seedInstall = Effect.gen(function* () {
  const app = yield* seedApp();
  const installId = yield* seedAppInstall(app);

  return { appId: app.appId, installId } satisfies SeededInstall;
});

interface SeedInvocationOptions {
  readonly install: SeededInstall;
  readonly id: string;
  readonly fields: Partial<Prisma.AppInvocationUncheckedCreateInput>;
}

const seedInvocation = Effect.fn("test.seedStuckAppInvocation")(function* ({
  install,
  id,
  fields,
}: SeedInvocationOptions) {
  const db = yield* PrismaService;

  yield* db.appInvocation.create({
    data: {
      id,
      kind: "Command",
      name: "deploy",
      appId: install.appId,
      installId: install.installId,
      organizationId: REINTERSECT_ORG_ID,
      invokerMemberId: BRUNO_MEMBER_ID,
      teamId: ALL_HANDS_TEAM_ID,
      token: { create: { tokenHash: `hash-${id}`, respondBy: ahead(Duration.minutes(5)) } },
      ...fields,
    },
  });
});

const loadInvocation = (id: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.appInvocation.findUniqueOrThrow({
      where: { id },
      select: {
        status: true,
        visibility: true,
        failureReason: true,
        failureMessage: true,
        answeredAt: true,
        expiresAt: true,
        token: { select: { tokenHash: true } },
      },
    }),
  );

const capturedEvents = (event: string) =>
  PosthogTest.pipe(
    Effect.flatMap((posthog) => posthog.getCapturedEvents),
    Effect.map((events) => Array.filter(events, (captured) => captured.event === event)),
  );

const EXPIRED = {
  status: "Failed",
  visibility: null,
  failureReason: "timeout",
  failureMessage: null,
  answeredAt: new Date(NOW),
  expiresAt: null,
  token: null,
};

describe("ExpireStuckAppInvocations", () => {
  it.effect("fails a run still Running after the answer deadline and its grace as a timeout", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      const install = yield* seedInstall;

      yield* seedInvocation({ install, id: "stuck", fields: { createdAt: ago(STALE_RUNNING) } });
      yield* seedInvocation({ install, id: "fresh", fields: { createdAt: ago(FRESH_RUNNING) } });
      yield* sweep;

      expect(yield* loadInvocation("stuck")).toEqual(EXPIRED);
      expect(yield* loadInvocation("fresh")).toMatchObject({
        status: "Running",
        failureReason: null,
        token: { tokenHash: "hash-fresh" },
      });

      const failed = yield* capturedEvents("app_command_failed");

      expect(failed).toHaveLength(1);
      expect(failed[0]).toMatchObject({
        distinctId: BRUNO_USER_ID,
        properties: {
          app_id: install.appId,
          command: "deploy",
          reason: "timeout",
          circle_id: ALL_HANDS_TEAM_ID,
          member_id: BRUNO_MEMBER_ID,
          workspace_id: REINTERSECT_ORG_ID,
        },
      });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("expires an agent's stuck preview try without counting it as a member's run", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      const install = yield* seedInstall;

      yield* seedInvocation({
        install,
        id: "try",
        fields: { createdAt: ago(STALE_RUNNING), teamId: null, partnerMemberId: null },
      });
      yield* sweep;

      expect(yield* loadInvocation("try")).toEqual(EXPIRED);
      expect(yield* capturedEvents("app_command_failed")).toEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("fails a Deferred run past its expiresAt and leaves one still inside it", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      const install = yield* seedInstall;

      yield* seedInvocation({
        install,
        id: "lapsed",
        fields: {
          status: "Deferred",
          visibility: "Private",
          createdAt: ago(Duration.minutes(16)),
          expiresAt: ago(Duration.minutes(1)),
        },
      });
      yield* seedInvocation({
        install,
        id: "waiting",
        fields: {
          status: "Deferred",
          visibility: "Public",
          createdAt: ago(Duration.minutes(10)),
          expiresAt: ahead(Duration.minutes(5)),
        },
      });
      yield* sweep;

      expect(yield* loadInvocation("lapsed")).toEqual(EXPIRED);
      expect(yield* loadInvocation("waiting")).toEqual({
        status: "Deferred",
        visibility: "Public",
        failureReason: null,
        failureMessage: null,
        answeredAt: null,
        expiresAt: ahead(Duration.minutes(5)),
        token: { tokenHash: "hash-waiting" },
      });
      expect(yield* capturedEvents("app_command_failed")).toHaveLength(1);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("never touches an Answered or already Failed run, however old", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      const install = yield* seedInstall;

      yield* seedInvocation({
        install,
        id: "private-answer",
        fields: {
          status: "Answered",
          visibility: "Private",
          createdAt: ago(Duration.hours(25)),
          answeredAt: ago(Duration.hours(25)),
          expiresAt: ago(Duration.hours(1)),
        },
      });
      yield* seedInvocation({
        install,
        id: "public-answer",
        fields: {
          status: "Answered",
          visibility: "Public",
          createdAt: ago(Duration.minutes(10)),
          answeredAt: ago(Duration.minutes(10)),
        },
      });
      yield* seedInvocation({
        install,
        id: "unreachable",
        fields: {
          status: "Failed",
          failureReason: "unreachable",
          createdAt: ago(Duration.minutes(10)),
          answeredAt: ago(Duration.minutes(10)),
        },
      });

      const before = yield* Effect.forEach(
        ["private-answer", "public-answer", "unreachable"],
        loadInvocation,
      );

      yield* sweep;

      expect(
        yield* Effect.forEach(["private-answer", "public-answer", "unreachable"], loadInvocation),
      ).toEqual(before);
      expect(yield* capturedEvents("app_command_failed")).toEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("captures a stuck message action's failure with its install kind and host", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      const install = yield* seedInstall;

      yield* seedInvocation({
        install,
        id: "stuck-action",
        fields: {
          kind: "MessageAction",
          name: "create-issue",
          context: "Message",
          createdAt: ago(STALE_RUNNING),
        },
      });
      yield* sweep;

      expect(yield* loadInvocation("stuck-action")).toEqual(EXPIRED);
      expect(yield* capturedEvents("app_command_failed")).toEqual([]);

      const failed = yield* capturedEvents("app_message_action_failed");

      expect(failed).toHaveLength(1);
      expect(failed[0]).toMatchObject({
        distinctId: BRUNO_USER_ID,
        properties: {
          app_id: install.appId,
          install_kind: "workspace",
          action_id: "create-issue",
          host: "conversation",
          reason: "timeout",
        },
      });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("leaves a run the app answers after the sweep read it", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      const db = yield* PrismaService;
      const install = yield* seedInstall;

      yield* seedInvocation({
        install,
        id: "late-answer",
        fields: { createdAt: ago(STALE_RUNNING) },
      });

      const answerOnce = yield* Effect.once(
        claimAppInvocation("late-answer").pipe(Effect.provideService(PrismaService, db)),
      );
      const answeredMidSweep = {
        ...db,
        appInvocation: {
          ...db.appInvocation,
          findMany: (args: Prisma.AppInvocationFindManyArgs) =>
            db.appInvocation.findMany(args).pipe(Effect.tap(() => answerOnce)),
        },
      } as unknown as PrismaService;

      yield* sweep.pipe(Effect.provideService(PrismaService, answeredMidSweep));

      expect(yield* loadInvocation("late-answer")).toMatchObject({
        status: "Answered",
        failureReason: null,
        answeredAt: new Date(NOW),
        token: { tokenHash: "hash-late-answer" },
      });
      expect(yield* capturedEvents("app_command_failed")).toEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("expires the oldest page each run and the rest on the next run", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      const db = yield* PrismaService;
      const install = yield* seedInstall;

      yield* db.appInvocation.createMany({
        data: Array.makeBy(PAGE_SIZE + 1, (index) => ({
          id: `paged-${index}`,
          kind: "Command" as const,
          name: "deploy",
          appId: install.appId,
          installId: install.installId,
          organizationId: REINTERSECT_ORG_ID,
          invokerMemberId: BRUNO_MEMBER_ID,
          teamId: ALL_HANDS_TEAM_ID,
          createdAt: new Date(ago(Duration.minutes(10)).getTime() + index * 1000),
        })),
      });
      yield* sweep;

      expect(
        yield* db.appInvocation.findMany({ where: { status: "Running" }, select: { id: true } }),
      ).toEqual([{ id: `paged-${PAGE_SIZE}` }]);
      expect(yield* db.appInvocation.count({ where: { status: "Failed" } })).toBe(PAGE_SIZE);

      yield* sweep;

      expect(yield* db.appInvocation.count({ where: { status: "Failed" } })).toBe(PAGE_SIZE + 1);
      expect(yield* capturedEvents("app_command_failed")).toHaveLength(PAGE_SIZE + 1);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("still expires a stuck run when the analytics capture fails", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      const posthog = yield* PosthogTest;
      const install = yield* seedInstall;

      yield* seedInvocation({
        install,
        id: "unmeasured",
        fields: { createdAt: ago(STALE_RUNNING) },
      });
      yield* posthog.failCaptures;
      yield* sweep;

      expect(yield* loadInvocation("unmeasured")).toEqual(EXPIRED);
      expect(yield* posthog.getCaptureAttempts).toHaveLength(1);
      expect(yield* posthog.getCapturedEvents).toEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

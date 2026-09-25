import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_MEMBER_TEAM_MEMBER_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { NotificationKeys } from "@reintersect/effect/schema";
import { Effect, Exit } from "effect";
import { NoSuchElementException } from "effect/Cause";
import {
  createAllDbsLayer,
  runMutator,
  runTransaction,
  seedAppStream,
  seedAppStreamSubscription,
} from "#__test__/index";
import { NotAllowedException } from "#effect/errors";
import { appStreamClientMutators } from "#mutations/appStream";

const brunoCtx = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };
const fabiaCtx = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };
const austinCtx = { memberId: AUSTIN_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: AUSTIN_USER_ID };

const HOUR = 3_600_000;

const wallClock = Effect.sync(() => Date.now());

const expectBetween = (value: Date | null | undefined, from: number, to: number) => {
  expect(value?.getTime()).toBeGreaterThanOrEqual(from);
  expect(value?.getTime()).toBeLessThanOrEqual(to);
};

const sandboxBrunoCtx = Effect.gen(function* () {
  const db = yield* PrismaService;

  const member = yield* db.member.findFirstOrThrow({
    where: { organizationId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
  });

  return { memberId: member.id, orgId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID };
});

interface SeedStreamNotificationOptions {
  memberId: string;
  appStreamId: string;
}

const seedStreamNotification = Effect.fn("test.seedStreamNotification")(function* ({
  memberId,
  appStreamId,
}: SeedStreamNotificationOptions) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.notification.create({
    data: {
      id,
      body: "App activity",
      data: {},
      memberId,
      notificationType: "app-stream-activity",
      readKeys: [NotificationKeys.appStream(appStreamId)],
      deleteKeys: [NotificationKeys.appStream(appStreamId)],
    },
  });

  return id;
});

const findSubscription = (appStreamId: string, teamMemberId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.appStreamSubscription.findUnique({
      where: { appStreamId_teamMemberId: { appStreamId, teamMemberId } },
    }),
  );

describe("[zero.client] appStream subscriptions", () => {
  it.effect(
    "subscribe inserts then updates the caller's row and unsubscribe writes a tombstone",
    () =>
      Effect.gen(function* () {
        const streamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });
        const rowId = createId();
        const start = yield* wallClock;

        yield* runMutator(appStreamClientMutators.subscribe, {
          args: { appStreamId: streamId, id: rowId },
          ctx: fabiaCtx,
        });
        const inserted = yield* findSubscription(streamId, ALL_HANDS_MEMBER_TEAM_MEMBER_ID);

        yield* runMutator(appStreamClientMutators.unsubscribe, {
          args: { appStreamId: streamId, id: createId() },
          ctx: fabiaCtx,
        });
        const tombstone = yield* findSubscription(streamId, ALL_HANDS_MEMBER_TEAM_MEMBER_ID);

        yield* runMutator(appStreamClientMutators.subscribe, {
          args: { appStreamId: streamId, id: createId() },
          ctx: fabiaCtx,
        });
        const resubscribed = yield* findSubscription(streamId, ALL_HANDS_MEMBER_TEAM_MEMBER_ID);
        const end = yield* wallClock;

        expect(inserted).toMatchObject({ id: rowId, subscribed: true });
        expectBetween(inserted?.lastSeenAt, start, end);
        expect(tombstone).toMatchObject({
          id: rowId,
          subscribed: false,
          lastSeenAt: inserted?.lastSeenAt,
        });
        expect(resubscribed).toMatchObject({ id: rowId, subscribed: true });
        expectBetween(resubscribed?.lastSeenAt, inserted?.lastSeenAt?.getTime() ?? start, end);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "unsubscribe deletes only the caller's notifications for that stream and returns their ids",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const streamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });
        const otherStreamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });
        const mine = yield* seedStreamNotification({
          memberId: FABIA_MEMBER_ID,
          appStreamId: streamId,
        });
        const otherStream = yield* seedStreamNotification({
          memberId: FABIA_MEMBER_ID,
          appStreamId: otherStreamId,
        });
        const otherMember = yield* seedStreamNotification({
          memberId: BRUNO_MEMBER_ID,
          appStreamId: streamId,
        });

        const deleted = yield* runTransaction(
          appStreamClientMutators.unsubscribe.effect({
            args: { appStreamId: streamId, id: createId() },
            ctx: fabiaCtx,
          }),
        );
        const remaining = yield* db.notification.findMany({
          where: { id: { in: [mine, otherStream, otherMember] } },
          select: { id: true },
        });

        expect(deleted).toStrictEqual({
          teamId: ALL_HANDS_TEAM_ID,
          wasSubscribed: true,
          dismissedIds: [mine],
        });
        expect(remaining.map(({ id }) => id).sort()).toEqual([otherStream, otherMember].sort());
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "rejects callers outside the stream's circle or workspace",
    () =>
      Effect.gen(function* () {
        const frensStreamId = yield* seedAppStream({ teamId: FRENS_TEAM_ID });
        const streamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });
        const outsiderCtx = yield* sandboxBrunoCtx;

        const nonMember = yield* runMutator(appStreamClientMutators.subscribe, {
          args: { appStreamId: frensStreamId, id: createId() },
          ctx: fabiaCtx,
        }).pipe(Effect.exit);
        const otherWorkspace = yield* runMutator(appStreamClientMutators.unsubscribe, {
          args: { appStreamId: streamId, id: createId() },
          ctx: outsiderCtx,
        }).pipe(Effect.exit);
        const otherWorkspaceSeen = yield* runMutator(appStreamClientMutators.markSeen, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            streams: [{ appStreamId: streamId, id: createId() }],
            throughActivityAt: 0,
          },
          ctx: outsiderCtx,
        }).pipe(Effect.exit);

        expect(nonMember).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(otherWorkspace).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(otherWorkspaceSeen).toStrictEqual(Exit.fail(new NoSuchElementException()));
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("[zero.client] appStream.markSeen", () => {
  it.effect(
    "clamps to now, moves forward only, skips unknown streams, and marks rows read",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const freshId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });
        const seenId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });
        const frensStreamId = yield* seedAppStream({ teamId: FRENS_TEAM_ID });
        const start = yield* wallClock;
        const seenRowId = yield* seedAppStreamSubscription({
          appStreamId: seenId,
          teamMemberId: ALL_HANDS_MEMBER_TEAM_MEMBER_ID,
          subscribed: false,
          lastSeenAt: new Date(start - 2 * HOUR),
        });
        const freshNotification = yield* seedStreamNotification({
          memberId: FABIA_MEMBER_ID,
          appStreamId: freshId,
        });
        const seenNotification = yield* seedStreamNotification({
          memberId: FABIA_MEMBER_ID,
          appStreamId: seenId,
        });
        const freshRowId = createId();

        const readIds = yield* runTransaction(
          appStreamClientMutators.markSeen.effect({
            args: {
              teamId: ALL_HANDS_TEAM_ID,
              streams: [
                { appStreamId: freshId, id: freshRowId },
                { appStreamId: seenId, id: createId() },
                { appStreamId: "missing-stream", id: createId() },
                { appStreamId: frensStreamId, id: createId() },
              ],
              throughActivityAt: start - HOUR,
            },
            ctx: fabiaCtx,
          }),
        );
        const fresh = yield* findSubscription(freshId, ALL_HANDS_MEMBER_TEAM_MEMBER_ID);
        const seen = yield* findSubscription(seenId, ALL_HANDS_MEMBER_TEAM_MEMBER_ID);

        yield* runMutator(appStreamClientMutators.markSeen, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            streams: [{ appStreamId: seenId, id: createId() }],
            throughActivityAt: start - 3 * HOUR,
          },
          ctx: fabiaCtx,
        });
        const afterStale = yield* findSubscription(seenId, ALL_HANDS_MEMBER_TEAM_MEMBER_ID);

        yield* runMutator(appStreamClientMutators.markSeen, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            streams: [{ appStreamId: freshId, id: createId() }],
            throughActivityAt: start + 24 * HOUR,
          },
          ctx: fabiaCtx,
        });
        const clamped = yield* findSubscription(freshId, ALL_HANDS_MEMBER_TEAM_MEMBER_ID);
        const end = yield* wallClock;
        const notifications = yield* db.notification.findMany({
          where: { id: { in: [freshNotification, seenNotification] } },
          select: { isRead: true },
        });

        expect([...readIds].sort()).toEqual([freshNotification, seenNotification].sort());
        expect(fresh).toMatchObject({
          id: freshRowId,
          subscribed: true,
          lastSeenAt: new Date(start - HOUR),
        });
        expect(seen).toMatchObject({
          id: seenRowId,
          subscribed: false,
          lastSeenAt: new Date(start - HOUR),
        });
        expect(afterStale?.lastSeenAt).toEqual(new Date(start - HOUR));
        expectBetween(clamped?.lastSeenAt, start, end);
        expect(notifications.every(({ isRead }) => isRead)).toBe(true);
        expect(
          yield* db.appStreamSubscription.count({ where: { appStreamId: frensStreamId } }),
        ).toBe(0);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("[zero.client] appStream admin settings", () => {
  it.effect(
    "lets circle admins edit settings and rejects members",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const streamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });
        yield* db.appStream.update({
          where: { id: streamId },
          data: { avatarUrl: "https://example.com/a.png" },
        });

        const memberResults = yield* Effect.all([
          runMutator(appStreamClientMutators.update, {
            args: { id: streamId, name: "Nope" },
            ctx: fabiaCtx,
          }).pipe(Effect.exit),
          runMutator(appStreamClientMutators.setDelivery, {
            args: { id: streamId, delivery: "instant" },
            ctx: fabiaCtx,
          }).pipe(Effect.exit),
          runMutator(appStreamClientMutators.revoke, {
            args: { id: streamId },
            ctx: fabiaCtx,
          }).pipe(Effect.exit),
        ]);

        yield* runMutator(appStreamClientMutators.update, {
          args: { id: streamId, name: "  Release bot  " },
          ctx: austinCtx,
        });
        const renamed = yield* db.appStream.findUniqueOrThrow({ where: { id: streamId } });
        yield* runMutator(appStreamClientMutators.update, {
          args: { id: streamId, avatarUrl: null, avatarToolkitSlug: "github" },
          ctx: brunoCtx,
        });
        yield* runMutator(appStreamClientMutators.setDelivery, {
          args: { id: streamId, delivery: "instant" },
          ctx: austinCtx,
        });
        const updated = yield* db.appStream.findUniqueOrThrow({ where: { id: streamId } });

        expect(memberResults).toStrictEqual([
          Exit.fail(new NoSuchElementException()),
          Exit.fail(new NoSuchElementException()),
          Exit.fail(new NoSuchElementException()),
        ]);
        expect(renamed).toMatchObject({
          name: "Release bot",
          avatarUrl: "https://example.com/a.png",
        });
        expect(updated).toMatchObject({
          name: "Release bot",
          avatarUrl: null,
          avatarToolkitSlug: "github",
          delivery: "instant",
          revokedAt: null,
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "clears an uploaded avatar key only when asked and only for admins",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const streamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });
        yield* db.appStream.update({
          where: { id: streamId },
          data: { avatarKey: "app-streams/avatar.png" },
        });

        const memberClear = yield* runMutator(appStreamClientMutators.update, {
          args: { id: streamId, clearAvatarKey: true },
          ctx: fabiaCtx,
        }).pipe(Effect.exit);
        yield* runMutator(appStreamClientMutators.update, {
          args: { id: streamId, name: "Renamed" },
          ctx: austinCtx,
        });
        const kept = yield* db.appStream.findUniqueOrThrow({ where: { id: streamId } });
        yield* runMutator(appStreamClientMutators.update, {
          args: { id: streamId, clearAvatarKey: false },
          ctx: austinCtx,
        });
        const keptOnFalse = yield* db.appStream.findUniqueOrThrow({ where: { id: streamId } });
        yield* runMutator(appStreamClientMutators.update, {
          args: { id: streamId, clearAvatarKey: true },
          ctx: austinCtx,
        });
        const cleared = yield* db.appStream.findUniqueOrThrow({ where: { id: streamId } });

        expect(memberClear).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(kept).toMatchObject({ name: "Renamed", avatarKey: "app-streams/avatar.png" });
        expect(keptOnFalse.avatarKey).toBe("app-streams/avatar.png");
        expect(cleared).toMatchObject({ name: "Renamed", avatarKey: null });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "rejects an empty or over-long avatar toolkit slug",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const streamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });

        const results = yield* Effect.all([
          runMutator(appStreamClientMutators.update, {
            args: { id: streamId, avatarToolkitSlug: "" },
            ctx: austinCtx,
          }).pipe(Effect.exit),
          runMutator(appStreamClientMutators.update, {
            args: { id: streamId, avatarToolkitSlug: "a".repeat(101) },
            ctx: austinCtx,
          }).pipe(Effect.exit),
        ]);
        const stream = yield* db.appStream.findUniqueOrThrow({ where: { id: streamId } });

        expect(results.map(Exit.isFailure)).toStrictEqual([true, true]);
        expect(stream.avatarToolkitSlug).toBeNull();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "revokes once and rejects edits on a revoked stream",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const streamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });

        yield* runMutator(appStreamClientMutators.revoke, {
          args: { id: streamId },
          ctx: austinCtx,
        });
        const revoked = yield* db.appStream.findUniqueOrThrow({ where: { id: streamId } });
        const repeated = yield* runMutator(appStreamClientMutators.revoke, {
          args: { id: streamId },
          ctx: brunoCtx,
        }).pipe(Effect.exit);
        const edit = yield* runMutator(appStreamClientMutators.update, {
          args: { id: streamId, name: "Too late" },
          ctx: austinCtx,
        }).pipe(Effect.exit);
        const delivery = yield* runMutator(appStreamClientMutators.setDelivery, {
          args: { id: streamId, delivery: "instant" },
          ctx: austinCtx,
        }).pipe(Effect.exit);
        const subscribe = yield* runMutator(appStreamClientMutators.subscribe, {
          args: { appStreamId: streamId, id: createId() },
          ctx: fabiaCtx,
        }).pipe(Effect.exit);
        const stream = yield* db.appStream.findUniqueOrThrow({ where: { id: streamId } });

        expect(repeated).toStrictEqual(Exit.succeed(undefined));
        expect(edit).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: "The app stream is revoked" })),
        );
        expect(delivery).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: "The app stream is revoked" })),
        );
        expect(subscribe).toStrictEqual(Exit.succeed(undefined));
        expect(revoked.revokedAt).not.toBeNull();
        expect(stream).toMatchObject({ name: "Deploys", revokedAt: revoked.revokedAt });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "reports only the settings a call actually changed",
    () =>
      Effect.gen(function* () {
        const streamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });

        const renamed = { id: streamId, name: "Release bot", avatarToolkitSlug: "github" };
        const firstUpdate = yield* runTransaction(
          appStreamClientMutators.update.effect({ args: renamed, ctx: austinCtx }),
        );
        const repeatedUpdate = yield* runTransaction(
          appStreamClientMutators.update.effect({ args: renamed, ctx: austinCtx }),
        );
        const firstDelivery = yield* runTransaction(
          appStreamClientMutators.setDelivery.effect({
            args: { id: streamId, delivery: "instant" },
            ctx: austinCtx,
          }),
        );
        const repeatedDelivery = yield* runTransaction(
          appStreamClientMutators.setDelivery.effect({
            args: { id: streamId, delivery: "instant" },
            ctx: austinCtx,
          }),
        );
        const subscribed = yield* runTransaction(
          appStreamClientMutators.subscribe.effect({
            args: { appStreamId: streamId, id: createId() },
            ctx: fabiaCtx,
          }),
        );
        const firstRevoke = yield* runTransaction(
          appStreamClientMutators.revoke.effect({ args: { id: streamId }, ctx: austinCtx }),
        );
        const repeatedRevoke = yield* runTransaction(
          appStreamClientMutators.revoke.effect({ args: { id: streamId }, ctx: austinCtx }),
        );
        const results = [
          firstUpdate,
          repeatedUpdate,
          firstDelivery,
          repeatedDelivery,
          subscribed,
          firstRevoke,
          repeatedRevoke,
        ];

        expect(results).toStrictEqual([
          { teamId: ALL_HANDS_TEAM_ID, changed: ["name", "avatar"] },
          { teamId: ALL_HANDS_TEAM_ID, changed: [] },
          { teamId: ALL_HANDS_TEAM_ID, changed: true },
          { teamId: ALL_HANDS_TEAM_ID, changed: false },
          { teamId: ALL_HANDS_TEAM_ID, wasSubscribed: true },
          { teamId: ALL_HANDS_TEAM_ID, revoked: true },
          { teamId: ALL_HANDS_TEAM_ID, revoked: false },
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

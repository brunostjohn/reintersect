import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_ADMIN_TEAM_MEMBER_ID,
  ALL_HANDS_MEMBER_TEAM_MEMBER_ID,
  ALL_HANDS_OWNER_TEAM_MEMBER_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import { deterministicUlid } from "@reintersect/database/ulid";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer, Order } from "effect";
import { beforeEach, vi } from "vitest";
import {
  resolveAppStreamEpisodeCreators,
  resolveAppStreamRecipients,
} from "#notifications/appStreamRecipients";

const NOW = new Date("2026-09-24T12:00:00.000Z");
const EVENT_ID = deterministicUlid(5000, "event-1");
const ACTIVE_UNMUTED_NOTIFICATION_MEMBER_WHERE = {
  disabled: false,
  member: {
    deactivated: false,
    user: {
      firstName: { not: null },
      lastName: { not: null },
    },
  },
  NOT: {
    notificationsMutedAt: { not: null },
    OR: [{ notificationsMutedUntil: null }, { notificationsMutedUntil: { gt: NOW } }],
  },
};

const findTeamMembers = vi.fn(() =>
  Effect.succeed<Array<{ memberId: string }>>([{ memberId: "member-1" }, { memberId: "member-2" }]),
);
const findSubscriptions = vi.fn(() =>
  Effect.succeed<Array<{ teamMember: { memberId: string } }>>([]),
);

const PrismaLayer = Layer.succeed(PrismaService, {
  appStreamSubscription: { findMany: findSubscriptions },
  teamMember: { findMany: findTeamMembers },
} as never);

describe("app stream notification recipients", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.effect("selects active unmuted circle members of an unrevoked stream", () =>
    Effect.gen(function* () {
      const members = yield* resolveAppStreamRecipients({
        appStreamId: "stream-1",
        now: NOW,
        teamId: "team-1",
      });

      expect(members).toEqual(["member-1", "member-2"]);
      expect(findTeamMembers).toHaveBeenCalledWith({
        where: {
          ...ACTIVE_UNMUTED_NOTIFICATION_MEMBER_WHERE,
          teamId: "team-1",
          team: { appStreams: { some: { id: "stream-1", revokedAt: null } } },
          AND: [
            {
              NOT: {
                appStreamSubscriptions: { some: { appStreamId: "stream-1", subscribed: false } },
              },
            },
          ],
        },
        select: { memberId: true },
      });
    }).pipe(Effect.provide(PrismaLayer)),
  );

  it.effect("ignores the circle notification mode", () =>
    Effect.gen(function* () {
      yield* resolveAppStreamRecipients({ appStreamId: "stream-1", now: NOW, teamId: "team-1" });

      expect(findTeamMembers).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.not.objectContaining({ notificationMode: expect.anything() }),
        }),
      );
    }).pipe(Effect.provide(PrismaLayer)),
  );

  it.effect("returns nobody when the stream is revoked", () =>
    Effect.gen(function* () {
      findTeamMembers.mockReturnValueOnce(Effect.succeed([]));

      expect(
        yield* resolveAppStreamRecipients({ appStreamId: "stream-1", now: NOW, teamId: "team-1" }),
      ).toEqual([]);
    }).pipe(Effect.provide(PrismaLayer)),
  );

  it.effect("drops members who have seen the stream past the event", () =>
    Effect.gen(function* () {
      findSubscriptions.mockReturnValueOnce(
        Effect.succeed([{ teamMember: { memberId: "member-2" } }]),
      );

      const creators = yield* resolveAppStreamEpisodeCreators({
        appStreamId: "stream-1",
        eventId: EVENT_ID,
        memberIds: ["member-1", "member-2"],
      });

      expect(creators).toEqual(["member-1"]);
      expect(findSubscriptions).toHaveBeenCalledWith({
        where: {
          appStreamId: "stream-1",
          lastSeenAt: { gte: new Date(5000) },
          teamMember: { memberId: { in: ["member-1", "member-2"] } },
        },
        select: { teamMember: { select: { memberId: true } } },
      });
    }).pipe(Effect.provide(PrismaLayer)),
  );

  it.effect("skips the watermark lookup without candidates", () =>
    Effect.gen(function* () {
      expect(
        yield* resolveAppStreamEpisodeCreators({
          appStreamId: "stream-1",
          eventId: EVENT_ID,
          memberIds: [],
        }),
      ).toEqual([]);
      expect(findSubscriptions).not.toHaveBeenCalled();
    }).pipe(Effect.provide(PrismaLayer)),
  );
});

describe("app stream notification recipients against Postgres", () => {
  const STREAM_ID = "app-stream-recipients-stream";

  const recipients = resolveAppStreamRecipients({
    appStreamId: STREAM_ID,
    now: NOW,
    teamId: ALL_HANDS_TEAM_ID,
  }).pipe(Effect.map(Array.sort(Order.string)));

  it.effect(
    "keeps subscribed members and drops tombstoned, muted, and disabled members",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.appStream.create({
          data: { id: STREAM_ID, name: "Deploys", teamId: ALL_HANDS_TEAM_ID },
        });
        const everyone = yield* recipients;

        yield* db.appStreamSubscription.createMany({
          data: [
            {
              appStreamId: STREAM_ID,
              subscribed: true,
              teamMemberId: ALL_HANDS_OWNER_TEAM_MEMBER_ID,
            },
            {
              appStreamId: STREAM_ID,
              subscribed: false,
              teamMemberId: ALL_HANDS_MEMBER_TEAM_MEMBER_ID,
            },
          ],
        });
        yield* db.teamMember.update({
          where: { id: ALL_HANDS_ADMIN_TEAM_MEMBER_ID },
          data: {
            notificationsMutedAt: new Date(NOW.getTime() - 60_000),
            notificationsMutedUntil: null,
          },
        });
        const withMutedAustin = yield* recipients;

        yield* db.teamMember.update({
          where: { id: ALL_HANDS_ADMIN_TEAM_MEMBER_ID },
          data: { notificationsMutedUntil: new Date(NOW.getTime() - 1000) },
        });
        const withExpiredMute = yield* recipients;

        yield* db.teamMember.update({
          where: { id: ALL_HANDS_ADMIN_TEAM_MEMBER_ID },
          data: { disabled: true, notificationsMutedAt: null, notificationsMutedUntil: null },
        });
        const withDisabledAustin = yield* recipients;

        expect(everyone).toEqual(
          Array.sort([AUSTIN_MEMBER_ID, BRUNO_MEMBER_ID, FABIA_MEMBER_ID], Order.string),
        );
        expect(withMutedAustin).toEqual([BRUNO_MEMBER_ID]);
        expect(withExpiredMute).toEqual(
          Array.sort([AUSTIN_MEMBER_ID, BRUNO_MEMBER_ID], Order.string),
        );
        expect(withDisabledAustin).toEqual([BRUNO_MEMBER_ID]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});

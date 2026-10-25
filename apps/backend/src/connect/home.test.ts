import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { PrismaService } from "@reintersect/database";
import {
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database/seedIds";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Array, ConfigProvider, Effect, Option, TestClock } from "effect";
import { createServerTestLayer } from "#__test__/index";
import { connectHomeWorkspace } from "./home";

const TestLayer = createServerTestLayer({ seed: true });

const NOW = Date.parse("2026-10-25T12:00:00.000Z");

const SANDBOX_OWNER = { organizationId: SANDBOX_ORG_ID, ownerUserId: BRUNO_USER_ID };

const HOME_CONFIG = {
  REINTERSECT_HOME_ORGANIZATION_ID: REINTERSECT_ORG_ID,
  REINTERSECT_HOME_MEMBER_ID: FABIA_MEMBER_ID,
};

const withHomeConfig =
  (values: Record<string, string>) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.configProviderWith((current) =>
      Effect.withConfigProvider(
        effect,
        ConfigProvider.fromMap(new Map(Object.entries(values))).pipe(
          ConfigProvider.orElse(() => current),
        ),
      ),
    );

const capturedEvents = (name: string) =>
  Effect.flatMap(PosthogTest, (posthog) => posthog.getCapturedEvents).pipe(
    Effect.map(Array.filter(({ event }) => event === name)),
  );

describe("connectHomeWorkspace", () => {
  it.effect("connects a new workspace to the home workspace through an empty public circle", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* TestClock.setTime(NOW);

      const connected = yield* connectHomeWorkspace(SANDBOX_OWNER).pipe(
        withHomeConfig(HOME_CONFIG),
      );
      const home = yield* Option.match(connected, {
        onNone: () => Effect.dieMessage("expected a home connection"),
        onSome: Effect.succeed,
      });

      const homeCircle = yield* db.team.findUniqueOrThrow({
        where: { id: home.homeTeamId },
        include: { teamMembers: true, connectPeer: { include: { connection: true } } },
      });
      const peerCircle = yield* db.team.findUniqueOrThrow({
        where: { id: home.teamId },
        include: { connectPeer: true },
      });
      const homeMembers = yield* db.member.count({
        where: { organizationId: REINTERSECT_ORG_ID, deactivated: false },
      });

      expect(homeCircle).toMatchObject({
        orgId: REINTERSECT_ORG_ID,
        name: "Sandbox",
        emoji: "🤝",
        visibility: "public",
        external: true,
        kind: "chat",
        connectPeer: {
          role: "host",
          status: "active",
          backfill: "none",
          connection: {
            id: home.connectionId,
            status: "active",
            createdByMemberId: FABIA_MEMBER_ID,
          },
        },
      });
      expect(homeCircle.teamMembers).toHaveLength(homeMembers);
      expect(homeCircle.teamMembers).toContainEqual(
        expect.objectContaining({ memberId: FABIA_MEMBER_ID, role: "owner" }),
      );
      expect(Array.filter(homeCircle.teamMembers, ({ joinedAt }) => joinedAt === null)).toEqual([]);
      expect(peerCircle).toMatchObject({
        orgId: SANDBOX_ORG_ID,
        name: "Reintersect",
        emoji: "💜",
        visibility: "public",
        external: true,
        kind: "chat",
        connectPeer: {
          connectionId: home.connectionId,
          role: "peer",
          status: "active",
          backfill: "none",
        },
      });
      expect(
        yield* db.teamMessageBoardPost.count({
          where: { teamId: { in: [home.homeTeamId, home.teamId] } },
        }),
      ).toBe(0);
      expect(yield* db.connectDelivery.count({ where: { connectionId: home.connectionId } })).toBe(
        0,
      );
      expect(yield* capturedEvents("circle_connection_peer_joined")).toMatchObject([
        {
          properties: {
            target_connection_id: home.connectionId,
            peer_kind: "reintersect",
            via: "home",
          },
        },
      ]);
      expect(yield* capturedEvents("circle_connection_created")).toMatchObject([
        {
          properties: {
            target_circle_id: home.homeTeamId,
            target_connection_id: home.connectionId,
            backfill: "none",
            via: "home",
          },
        },
      ]);
      expect(yield* capturedEvents("circle_created")).toStrictEqual([]);

      const jobs = yield* Effect.flatMap(
        BackgroundJobsTest,
        (scheduled) => scheduled.getScheduledJobs,
      );

      expect(
        Array.filter(jobs, ({ jobId }) => jobId === "record-user-activation-in-marketing"),
      ).toStrictEqual([]);
      expect(
        Array.filter(jobs, ({ jobId }) => jobId === "sync-circle-to-meilisearch").map(
          ({ payload }) => payload,
        ),
      ).toEqual(expect.arrayContaining([{ teamId: home.homeTeamId }, { teamId: home.teamId }]));
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("connects a workspace once however often it runs", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* TestClock.setTime(NOW);

      const first = yield* connectHomeWorkspace(SANDBOX_OWNER).pipe(withHomeConfig(HOME_CONFIG));
      const second = yield* connectHomeWorkspace(SANDBOX_OWNER).pipe(withHomeConfig(HOME_CONFIG));

      expect(Option.isSome(first)).toBe(true);
      expect(second).toStrictEqual(Option.none());
      expect(
        yield* db.teamConnectionPeer.count({
          where: { organizationId: SANDBOX_ORG_ID, role: "peer" },
        }),
      ).toBe(1);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect(
    "does nothing until the home workspace is configured or when it cannot be reached",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW);

        const unconfigured = yield* connectHomeWorkspace(SANDBOX_OWNER);
        const missingWorkspace = yield* connectHomeWorkspace(SANDBOX_OWNER).pipe(
          withHomeConfig({ ...HOME_CONFIG, REINTERSECT_HOME_ORGANIZATION_ID: "missing-org" }),
        );
        const missingMember = yield* connectHomeWorkspace(SANDBOX_OWNER).pipe(
          withHomeConfig({ ...HOME_CONFIG, REINTERSECT_HOME_MEMBER_ID: "missing-member" }),
        );
        const missingOwner = yield* connectHomeWorkspace({
          organizationId: SANDBOX_ORG_ID,
          ownerUserId: "missing-user",
        }).pipe(withHomeConfig(HOME_CONFIG));

        expect([unconfigured, missingWorkspace, missingMember, missingOwner]).toStrictEqual(
          Array.replicate(Option.none(), 4),
        );
        expect(
          yield* db.teamConnectionPeer.count({ where: { organizationId: SANDBOX_ORG_ID } }),
        ).toBe(0);
      }).pipe(Effect.provide(TestLayer)),
  );
});

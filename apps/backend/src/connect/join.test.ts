import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID, SANDBOX_ORG_ID } from "@reintersect/database/seedIds";
import {
  ConnectAlreadyConnectedError,
  ConnectInviteInvalidError,
} from "@reintersect/effect/errors";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Duration, Effect, Exit, TestClock } from "effect";
import { createServerTestLayer, validParagraphContent } from "#__test__/index";
import { createInvite } from "./invite";
import { joinAsReintersectPeer } from "./join";
import { createHostConnection } from "./peers";
import {
  BRUNO_OWNER_FABIA_MEMBER,
  BRUNO_PAID,
  sandboxBrunoPaid,
  seedHostCircle,
} from "./testFixtures";

const TestLayer = createServerTestLayer({ seed: true });

const NOW = Date.parse("2026-09-28T12:00:00.000Z");

const daysAgo = (days: number) => new Date(NOW - Duration.toMillis(Duration.days(days)));

interface SeedPostOptions {
  readonly teamId: string;
  readonly authorId: string;
  readonly createdAt: Date;
}

const seedPost = ({ teamId, authorId, createdAt }: SeedPostOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamMessageBoardPost.create({
      data: {
        teamId,
        authorId,
        createdAt,
        title: validParagraphContent,
        content: validParagraphContent,
      },
    }),
  );

interface SeedReplyOptions {
  readonly postId: string;
  readonly authorId: string;
  readonly createdAt: Date;
  readonly internal?: boolean;
}

const seedReply = ({ postId, authorId, createdAt, internal = false }: SeedReplyOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamMessageBoardPostComment.create({
      data: { postId, authorId, createdAt, internal, content: validParagraphContent },
    }),
  );

const seedHistory = (teamId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const imported = yield* db.actor.create({
      data: { id: createId(), kind: "imported", displayName: "Old Slack user" },
    });

    yield* seedPost({ teamId, authorId: BRUNO_MEMBER_ID, createdAt: daysAgo(40) });

    const second = yield* seedPost({ teamId, authorId: FABIA_MEMBER_ID, createdAt: daysAgo(5) });
    const first = yield* seedPost({ teamId, authorId: BRUNO_MEMBER_ID, createdAt: daysAgo(10) });

    yield* seedPost({ teamId, authorId: imported.id, createdAt: daysAgo(3) });

    const firstLate = yield* seedReply({
      postId: first.id,
      authorId: FABIA_MEMBER_ID,
      createdAt: daysAgo(8),
    });
    const firstEarly = yield* seedReply({
      postId: first.id,
      authorId: BRUNO_MEMBER_ID,
      createdAt: daysAgo(9),
    });

    yield* seedReply({
      postId: first.id,
      authorId: BRUNO_MEMBER_ID,
      createdAt: daysAgo(7),
      internal: true,
    });
    yield* seedReply({ postId: second.id, authorId: imported.id, createdAt: daysAgo(4) });

    const secondReply = yield* seedReply({
      postId: second.id,
      authorId: BRUNO_MEMBER_ID,
      createdAt: daysAgo(4),
    });

    return [
      ["post", first.id, first.id],
      ["reply", firstEarly.id, first.id],
      ["reply", firstLate.id, first.id],
      ["post", second.id, second.id],
      ["reply", secondReply.id, second.id],
    ] as const;
  });

const seedInvitedConnection = Effect.gen(function* () {
  const teamId = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);
  const expected = yield* seedHistory(teamId);

  yield* TestClock.setTime(NOW);

  const created = yield* createHostConnection({ paid: BRUNO_PAID, teamId, backfill: "days30" });

  return {
    teamId,
    expected,
    connectionId: created.connection.id,
    hostPeerId: created.hostPeerId,
    token: created.invite.token,
  };
});

describe("joinAsReintersectPeer", () => {
  it.effect(
    "allocates a random suffix when the joining workspace already has the circle name",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { token } = yield* seedInvitedConnection;
        const paid = yield* sandboxBrunoPaid;
        yield* db.team.create({
          data: {
            name: "Launch partners",
            slug: "launch-partners",
            emoji: "🤝",
            visibility: "private",
            orgId: SANDBOX_ORG_ID,
          },
        });

        const joined = yield* joinAsReintersectPeer({ token, paid });

        expect(joined.slug).toMatch(/^launch-partners-[a-z0-9]{2}$/);
        expect(yield* db.team.findUniqueOrThrow({ where: { id: joined.teamId } })).toMatchObject({
          slug: joined.slug,
          orgId: SANDBOX_ORG_ID,
        });
      }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("creates the mirrored circle, activates the peer and queues the 30-day backfill", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const { connectionId, hostPeerId, token, expected } = yield* seedInvitedConnection;
      const paid = yield* sandboxBrunoPaid;

      const joined = yield* joinAsReintersectPeer({ token, paid });

      const circle = yield* db.team.findUniqueOrThrow({
        where: { id: joined.teamId },
        include: { teamMembers: true, connectPeer: true },
      });

      expect(circle).toMatchObject({
        name: "Launch partners",
        emoji: "🤝",
        slug: joined.slug,
        visibility: "private",
        external: true,
        orgId: SANDBOX_ORG_ID,
        teamMembers: [{ memberId: paid.member.id, role: "owner" }],
        connectPeer: {
          id: joined.peerId,
          connectionId,
          role: "peer",
          kind: "reintersect",
          status: "active",
          organizationId: SANDBOX_ORG_ID,
          displayName: "Sandbox",
          backfill: "days30",
        },
      });
      expect(joined.slug).toBe("launch-partners");
      expect(
        yield* db.teamConnection.findUniqueOrThrow({ where: { id: connectionId } }),
      ).toMatchObject({ status: "active" });
      expect(yield* db.connectInvite.findUniqueOrThrow({ where: { id: token } })).toMatchObject({
        consumedByPeerId: joined.peerId,
      });

      const deliveries = yield* db.connectDelivery.findMany({
        where: { targetPeerId: joined.peerId },
        orderBy: { id: "asc" },
      });

      expect(
        deliveries.map(({ objectKind, sourceRowId, sourceRootId }) => [
          objectKind,
          sourceRowId,
          sourceRootId,
        ]),
      ).toStrictEqual(expected.map((row) => [...row]));
      expect(deliveries.every(({ op, state }) => op === "backfill" && state === "pending")).toBe(
        true,
      );
      expect(deliveries.every(({ sourcePeerId }) => sourcePeerId === hostPeerId)).toBe(true);

      const captures = yield* posthog.getCapturedEvents;

      expect(
        captures.filter(({ event }) => event === "circle_connection_peer_joined"),
      ).toMatchObject([
        {
          properties: {
            target_connection_id: connectionId,
            peer_kind: "reintersect",
            via: "invite",
          },
        },
      ]);
      expect(captures.filter(({ event }) => event === "circle_created")).toMatchObject([
        { properties: { target_circle_id: joined.teamId, circle_external: true } },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("rejects a reused invite and the host's own workspace without side effects", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { connectionId, token } = yield* seedInvitedConnection;
      const paid = yield* sandboxBrunoPaid;

      yield* joinAsReintersectPeer({ token, paid, circleName: "Partners" });

      const reused = yield* Effect.exit(joinAsReintersectPeer({ token, paid }));
      const fresh = yield* createInvite({ connectionId, memberId: BRUNO_PAID.member.id });
      const sameWorkspace = yield* Effect.exit(
        joinAsReintersectPeer({ token: fresh.token, paid: BRUNO_PAID }),
      );
      const secondJoin = yield* Effect.exit(joinAsReintersectPeer({ token: fresh.token, paid }));

      expect(reused).toStrictEqual(
        Exit.fail(new ConnectInviteInvalidError({ reason: "consumed" })),
      );
      expect(sameWorkspace).toStrictEqual(Exit.fail(new ConnectAlreadyConnectedError()));
      expect(secondJoin).toStrictEqual(Exit.fail(new ConnectAlreadyConnectedError()));
      expect(yield* db.teamConnectionPeer.count({ where: { connectionId } })).toBe(2);
      expect(yield* db.team.count({ where: { orgId: SANDBOX_ORG_ID, name: "Partners" } })).toBe(1);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("makes a conversations-only host circle chat when another workspace joins", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const { teamId, token } = yield* seedInvitedConnection;
      const paid = yield* sandboxBrunoPaid;

      yield* db.team.update({ where: { id: teamId }, data: { kind: "posts" } });

      const joined = yield* joinAsReintersectPeer({ token, paid });

      const kinds = yield* db.team.findMany({
        where: { id: { in: [teamId, joined.teamId] } },
        select: { id: true, kind: true },
      });
      const changes = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "circle_kind_changed",
      );

      expect(kinds).toEqual(
        expect.arrayContaining([
          { id: teamId, kind: "chat" },
          { id: joined.teamId, kind: "chat" },
        ]),
      );
      expect(changes).toMatchObject([
        { properties: { from_kind: "posts", to_kind: "chat", via: "connect" } },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("makes the joining circle conversations only when the connection holds a forum", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { teamId, connectionId, token } = yield* seedInvitedConnection;
      const paid = yield* sandboxBrunoPaid;

      yield* db.team.update({ where: { id: teamId }, data: { kind: "posts" } });
      yield* db.teamConnectionPeer.create({
        data: {
          connectionId,
          kind: "discord",
          role: "peer",
          status: "active",
          chatChannelKind: "forum",
          displayName: "#launch-forum",
        },
      });

      const joined = yield* joinAsReintersectPeer({ token, paid });

      const kinds = yield* db.team.findMany({
        where: { id: { in: [teamId, joined.teamId] } },
        select: { id: true, kind: true },
      });

      expect(kinds).toEqual(
        expect.arrayContaining([
          { id: teamId, kind: "posts" },
          { id: joined.teamId, kind: "posts" },
        ]),
      );
    }).pipe(Effect.provide(TestLayer)),
  );
});

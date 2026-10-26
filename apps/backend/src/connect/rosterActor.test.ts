import { Headers } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID } from "@reintersect/database/seedIds";
import { ConnectPeerNotFoundError } from "@reintersect/effect/errors";
import {
  applyRosterJoin,
  applyRosterLeave,
  freezeRoster,
} from "@reintersect/effect/services/connect";
import { DiscordEmulatorTestLayer } from "@reintersect/effect/test/discordEmulator";
import { Effect, Exit, Layer } from "effect";
import { createServerTestLayer } from "#__test__/index";
import { CurrentPaid, type Paid } from "#middleware/paid/definition";
import { ConnectRPCLive } from "./handlers";
import { joinAsReintersectPeer } from "./join";
import { createHostConnection } from "./peers";
import { ConnectRPC } from "./rpc";
import { EncryptionTestLayer, makeSlackFake } from "./slackTestFixtures";
import {
  BRUNO_PAID,
  FABIA_PAID,
  sandboxBrunoPaid,
  seedHostCircle,
  seedSlackPeer,
} from "./testFixtures";

const TestLayer = Layer.mergeAll(
  createServerTestLayer({ seed: true }),
  EncryptionTestLayer,
  makeSlackFake().layer,
  DiscordEmulatorTestLayer,
);

const JOINED_AT = new Date("2026-10-04T12:00:00.000Z");
const ADA = "U0ADA";
const AVATAR_URL = "https://avatars.slack-edge.com/ada_192.png";

const ensureAs = (paid: Paid, peerId: string, externalUserId = ADA) =>
  ConnectRPC.accessHandler("EnsureRosterActor").pipe(
    Effect.flatMap((ensure) => ensure({ peerId, externalUserId }, Headers.empty)),
    Effect.provide(ConnectRPCLive),
    Effect.provideService(CurrentPaid, paid),
  );

const seedRoster = Effect.gen(function* () {
  const teamId = yield* seedHostCircle([{ memberId: BRUNO_MEMBER_ID, role: "owner" }]);
  const { connection, invite } = yield* createHostConnection({
    paid: BRUNO_PAID,
    teamId,
    backfill: "none",
  });
  const peerId = yield* seedSlackPeer({ connectionId: connection.id });

  yield* applyRosterJoin({
    peerId,
    member: { externalUserId: ADA, displayName: "Ada", avatarUrl: AVATAR_URL, isBot: false },
    at: JOINED_AT,
  });
  yield* applyRosterJoin({
    peerId,
    member: { externalUserId: "B0BOT", displayName: "Helper", avatarUrl: null, isBot: true },
    at: JOINED_AT,
  });

  return { peerId, inviteToken: invite.token };
});

const actorsFor = (peerId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.actor.findMany({
      where: { sourcePeerId: peerId },
      select: {
        id: true,
        kind: true,
        externalUserId: true,
        displayName: true,
        avatarUrl: true,
        externalWorkspaceName: true,
      },
    }),
  );

const linkedActorId = (peerId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectChannelMember
      .findUniqueOrThrow({
        where: { peerId_externalUserId: { peerId, externalUserId: ADA } },
        select: { actorId: true },
      })
      .pipe(Effect.map(({ actorId }) => actorId)),
  );

const notFound = Exit.fail(new ConnectPeerNotFoundError());

describe("ConnectRPC EnsureRosterActor", () => {
  it.effect("creates the external person once and links the roster row", () =>
    Effect.gen(function* () {
      const { peerId } = yield* seedRoster;

      const first = yield* ensureAs(BRUNO_PAID, peerId);
      const second = yield* ensureAs(BRUNO_PAID, peerId);

      expect(first.kind).toBe("person");
      expect(second).toStrictEqual(first);
      expect(yield* actorsFor(peerId)).toStrictEqual([
        {
          id: first.actorId,
          kind: "external",
          externalUserId: ADA,
          displayName: "Ada",
          avatarUrl: AVATAR_URL,
          externalWorkspaceName: "Rocicorp",
        },
      ]);
      expect(yield* linkedActorId(peerId)).toBe(first.actorId);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("links the person the channel already mirrored without rewriting them", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { peerId } = yield* seedRoster;
      const mirrored = yield* db.actor.create({
        data: {
          kind: "external",
          sourcePeerId: peerId,
          externalUserId: ADA,
          displayName: "Ada Lovelace",
          externalWorkspaceName: "Acme",
        },
      });

      const ensured = yield* ensureAs(BRUNO_PAID, peerId);

      expect(ensured).toStrictEqual({ actorId: mirrored.id, kind: "person" });
      expect(yield* actorsFor(peerId)).toMatchObject([
        { id: mirrored.id, displayName: "Ada Lovelace", externalWorkspaceName: "Acme" },
      ]);
      expect(yield* linkedActorId(peerId)).toBe(mirrored.id);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("serves a member of a peer circle on the same connection", () =>
    Effect.gen(function* () {
      const { peerId, inviteToken } = yield* seedRoster;
      const paid = yield* sandboxBrunoPaid;

      expect(yield* Effect.exit(ensureAs(paid, peerId))).toStrictEqual(notFound);

      yield* joinAsReintersectPeer({ token: inviteToken, paid });

      const ensured = yield* ensureAs(paid, peerId);

      expect(yield* linkedActorId(peerId)).toBe(ensured.actorId);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("resolves only active members of the connected REI circle", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { inviteToken } = yield* seedRoster;
      const paid = yield* sandboxBrunoPaid;
      const peer = yield* joinAsReintersectPeer({ token: inviteToken, paid });
      const ensured = yield* ensureAs(BRUNO_PAID, peer.peerId, paid.member.id);

      expect(ensured.kind).toBe("person");
      expect(yield* actorsFor(peer.peerId)).toMatchObject([
        { id: ensured.actorId, kind: "external", externalUserId: paid.member.id },
      ]);
      expect(yield* ensureAs(BRUNO_PAID, peer.peerId, paid.member.id)).toStrictEqual(ensured);
      expect(yield* Effect.exit(ensureAs(FABIA_PAID, peer.peerId, paid.member.id))).toStrictEqual(
        notFound,
      );
      expect(yield* Effect.exit(ensureAs(BRUNO_PAID, peer.peerId, BRUNO_MEMBER_ID))).toStrictEqual(
        notFound,
      );

      yield* db.member.update({ where: { id: paid.member.id }, data: { deactivated: true } });

      expect(yield* Effect.exit(ensureAs(BRUNO_PAID, peer.peerId, paid.member.id))).toStrictEqual(
        notFound,
      );

      yield* db.member.update({ where: { id: paid.member.id }, data: { deactivated: false } });
      yield* db.teamMember.updateMany({ where: { teamId: peer.teamId }, data: { disabled: true } });

      expect(yield* Effect.exit(ensureAs(BRUNO_PAID, peer.peerId, paid.member.id))).toStrictEqual(
        notFound,
      );

      yield* db.teamMember.updateMany({
        where: { teamId: peer.teamId },
        data: { disabled: false },
      });
      yield* db.teamConnectionPeer.update({
        where: { id: peer.peerId },
        data: { status: "disconnected" },
      });

      expect(yield* Effect.exit(ensureAs(BRUNO_PAID, peer.peerId, paid.member.id))).toStrictEqual(
        notFound,
      );
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("refuses a workspace member outside the connected circle", () =>
    Effect.gen(function* () {
      const { peerId } = yield* seedRoster;

      expect(yield* Effect.exit(ensureAs(FABIA_PAID, peerId))).toStrictEqual(notFound);
      expect(yield* actorsFor(peerId)).toStrictEqual([]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("links an app in the channel and a Slack user group as mention targets", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { peerId } = yield* seedRoster;
      const group = yield* db.connectChatUserGroup.create({
        data: {
          peerId,
          externalGroupId: "S0ONCALL",
          handle: "rocicorp-oncall",
          displayName: "Rocicorp on-call",
        },
      });

      const app = yield* ensureAs(BRUNO_PAID, peerId, "B0BOT");
      const oncall = yield* ensureAs(BRUNO_PAID, peerId, "S0ONCALL");

      expect(app.kind).toBe("app");
      expect(oncall.kind).toBe("group");
      expect(yield* ensureAs(BRUNO_PAID, peerId, "S0ONCALL")).toStrictEqual(oncall);
      expect(yield* actorsFor(peerId)).toStrictEqual(
        expect.arrayContaining([
          {
            id: app.actorId,
            kind: "external",
            externalUserId: "B0BOT",
            displayName: "Helper",
            avatarUrl: null,
            externalWorkspaceName: "Rocicorp",
          },
          {
            id: oncall.actorId,
            kind: "external",
            externalUserId: "S0ONCALL",
            displayName: "rocicorp-oncall",
            avatarUrl: null,
            externalWorkspaceName: "Rocicorp",
          },
        ]),
      );
      expect(
        yield* db.connectChatUserGroup.findUniqueOrThrow({
          where: { id: group.id },
          select: { actorId: true },
        }),
      ).toStrictEqual({ actorId: oncall.actorId });
      expect(yield* Effect.exit(ensureAs(FABIA_PAID, peerId, "S0ONCALL"))).toStrictEqual(notFound);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("refuses leavers, strangers, unknown groups and people on an ended channel", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { peerId } = yield* seedRoster;

      expect(yield* Effect.exit(ensureAs(BRUNO_PAID, peerId, "S0UNKNOWN"))).toStrictEqual(notFound);
      expect(yield* Effect.exit(ensureAs(BRUNO_PAID, peerId, "U0NOBODY"))).toStrictEqual(notFound);

      yield* freezeRoster({ peerId, at: JOINED_AT });
      yield* db.teamConnectionPeer.update({
        where: { id: peerId },
        data: { status: "disconnected" },
      });

      expect(yield* Effect.exit(ensureAs(BRUNO_PAID, peerId))).toStrictEqual(notFound);

      yield* db.teamConnectionPeer.update({
        where: { id: peerId },
        data: { status: "active", rosterFrozenAt: null },
      });
      yield* applyRosterLeave({
        peerId,
        externalUserId: ADA,
        at: new Date(JOINED_AT.getTime() + 60_000),
      });

      expect(yield* Effect.exit(ensureAs(BRUNO_PAID, peerId))).toStrictEqual(notFound);
      expect(yield* actorsFor(peerId)).toStrictEqual([]);
    }).pipe(Effect.provide(TestLayer)),
  );
});

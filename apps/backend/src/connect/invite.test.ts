import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID, BRUNO_USER_ID } from "@reintersect/database/seedIds";
import { ConnectInviteInvalidError } from "@reintersect/effect/errors";
import { CONNECT_INVITE_TTL } from "@reintersect/effect/schema";
import { connectAvatarPath, deriveAvatarKey } from "@reintersect/effect/utils";
import { DateTime, Duration, Effect, Exit, TestClock } from "effect";
import { createServerTestLayer } from "#__test__/index";
import { consumeInvite, createInvite, loadUsableInvite, readInvite } from "./invite";
import { createHostConnection } from "./peers";
import { BRUNO_OWNER_FABIA_MEMBER, BRUNO_PAID, seedHostCircle } from "./testFixtures";

const TestLayer = createServerTestLayer({ seed: true });

const CLOSED_INVITE_KEYS = new Set([
  "_tag",
  "connectionId",
  "hostOrganizationId",
  "hostWorkspaceLogoUrl",
  "hostWorkspaceName",
  "invitedBy",
  "reason",
]);

const invalid = (reason: ConnectInviteInvalidError["reason"]) =>
  Exit.fail(new ConnectInviteInvalidError({ reason }));

const seedConnection = Effect.gen(function* () {
  const teamId = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);

  const created = yield* createHostConnection({ paid: BRUNO_PAID, teamId, backfill: "days30" });

  return {
    teamId,
    connectionId: created.connection.id,
    hostPeerId: created.hostPeerId,
    nonce: created.connection.secret.linkNonce,
  };
});

const setBrunoImage = (image: string | null) =>
  Effect.flatMap(PrismaService, (db) =>
    db.user.update({ where: { id: BRUNO_USER_ID }, data: { image } }),
  );

describe("connect invites", () => {
  it.effect("describes an open invite with the inviter's session-free avatar", () =>
    Effect.gen(function* () {
      const { connectionId, nonce } = yield* seedConnection;

      yield* setBrunoImage("users/bruno.png");

      const { token, url, expiresAt } = yield* createInvite({
        connectionId,
        memberId: BRUNO_PAID.member.id,
      });
      const info = yield* readInvite(token);

      expect(url).toContain(`/connect/join/${token}`);
      expect(token.length).toBeGreaterThanOrEqual(43);
      expect(info).toMatchObject({
        _tag: "open",
        connectionId,
        hostOrganizationId: BRUNO_PAID.org.id,
        hostWorkspaceName: "Reintersect",
        circleName: "Launch partners",
        circleEmoji: "🤝",
        invitedBy: {
          id: BRUNO_MEMBER_ID,
          name: "Bruno St John",
          avatarUrl: connectAvatarPath({
            actorId: BRUNO_MEMBER_ID,
            key: deriveAvatarKey({ nonce, actorId: BRUNO_MEMBER_ID }),
          }),
        },
        paths: ["slack", "discord", "reintersect"],
      });
      expect(info.hostWorkspaceLogoUrl).toContain("reintersect-logo.png");
      expect(info._tag === "open" ? DateTime.toEpochMillis(info.expiresAt) : null).toBe(
        expiresAt.getTime(),
      );
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("leaves the avatar out for an inviter without a picture", () =>
    Effect.gen(function* () {
      const { connectionId } = yield* seedConnection;

      yield* setBrunoImage(null);

      const { token } = yield* createInvite({ connectionId, memberId: BRUNO_PAID.member.id });

      expect(yield* readInvite(token)).toMatchObject({
        invitedBy: { id: BRUNO_MEMBER_ID, name: "Bruno St John", avatarUrl: null },
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("names no inviter when the invite has no creator", () =>
    Effect.gen(function* () {
      const { connectionId } = yield* seedConnection;

      const { token } = yield* createInvite({ connectionId, memberId: null });

      expect(yield* readInvite(token)).toMatchObject({
        _tag: "open",
        hostWorkspaceName: "Reintersect",
        invitedBy: null,
        paths: ["slack", "discord", "reintersect"],
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("leaves Discord out when nobody from the host created the connection or invite", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { connectionId } = yield* seedConnection;

      yield* db.teamConnection.update({
        where: { id: connectionId },
        data: { createdByMemberId: null },
      });

      const { token } = yield* createInvite({ connectionId, memberId: null });

      expect(yield* readInvite(token)).toMatchObject({
        _tag: "open",
        paths: ["slack", "reintersect"],
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("consumes an invite exactly once and still describes who sent it", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { connectionId, hostPeerId } = yield* seedConnection;
      const { token } = yield* createInvite({ connectionId, memberId: BRUNO_PAID.member.id });

      yield* consumeInvite({ token, peerId: hostPeerId });

      const info = yield* readInvite(token);

      expect(yield* Effect.exit(consumeInvite({ token, peerId: hostPeerId }))).toStrictEqual(
        invalid("consumed"),
      );
      expect(yield* Effect.exit(loadUsableInvite(token))).toStrictEqual(invalid("consumed"));
      expect(info).toMatchObject({
        _tag: "closed",
        reason: "consumed",
        connectionId,
        hostWorkspaceName: "Reintersect",
        invitedBy: { id: BRUNO_MEMBER_ID, name: "Bruno St John" },
      });
      expect(new Set(Object.keys(info))).toStrictEqual(CLOSED_INVITE_KEYS);

      const row = yield* db.connectInvite.findUniqueOrThrow({ where: { id: token } });

      expect(row.consumedByPeerId).toBe(hostPeerId);
      expect(row.consumedAt).not.toBeNull();
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("describes expired invites and rejects unknown ones", () =>
    Effect.gen(function* () {
      const { connectionId, hostPeerId } = yield* seedConnection;
      const { token } = yield* createInvite({ connectionId, memberId: BRUNO_PAID.member.id });

      yield* TestClock.adjust(Duration.sum(CONNECT_INVITE_TTL, Duration.seconds(1)));

      expect(yield* readInvite(token)).toMatchObject({
        _tag: "closed",
        reason: "expired",
        hostWorkspaceName: "Reintersect",
        invitedBy: { name: "Bruno St John" },
      });
      expect(yield* Effect.exit(loadUsableInvite(token))).toStrictEqual(invalid("expired"));
      expect(yield* Effect.exit(consumeInvite({ token, peerId: hostPeerId }))).toStrictEqual(
        invalid("expired"),
      );
      expect(yield* Effect.exit(readInvite("not-a-token"))).toStrictEqual(invalid("unknown"));
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("describes invites to a revoked connection or a deleted circle as revoked", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const revoked = yield* seedConnection;
      const detached = yield* seedConnection;
      const revokedInvite = yield* createInvite({
        connectionId: revoked.connectionId,
        memberId: BRUNO_PAID.member.id,
      });
      const detachedInvite = yield* createInvite({
        connectionId: detached.connectionId,
        memberId: BRUNO_PAID.member.id,
      });

      yield* db.teamConnection.update({
        where: { id: revoked.connectionId },
        data: { status: "revoked" },
      });
      yield* db.teamConnectionPeer.update({
        where: { id: detached.hostPeerId },
        data: { teamId: null },
      });

      const described = yield* Effect.forEach([revokedInvite, detachedInvite], ({ token }) =>
        readInvite(token),
      );
      const usable = yield* Effect.forEach([revokedInvite, detachedInvite], ({ token }) =>
        Effect.exit(loadUsableInvite(token)),
      );

      expect(described).toMatchObject([
        { _tag: "closed", reason: "revoked", invitedBy: { name: "Bruno St John" } },
        { _tag: "closed", reason: "revoked", invitedBy: { name: "Bruno St John" } },
      ]);
      expect(usable).toStrictEqual([invalid("unknown"), invalid("unknown")]);
    }).pipe(Effect.provide(TestLayer)),
  );
});

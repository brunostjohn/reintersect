import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { BRUNO_USER_ID, REINTERSECT_ORG_ID, SANDBOX_ORG_ID } from "@reintersect/database/seedIds";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Effect, Option, TestClock } from "effect";
import { createServerTestLayer } from "#__test__/index";
import { joinConvertedWorkspace } from "./conversion";
import { CONNECT_INVITE_COOKIE, claimConnectInvite, readConnectInviteClaim } from "./inviteClaim";
import { createHostConnection } from "./peers";
import { BRUNO_OWNER_FABIA_MEMBER, BRUNO_PAID, seedHostCircle } from "./testFixtures";

const TestLayer = createServerTestLayer({ seed: true });

const NOW = Date.parse("2026-09-28T12:00:00.000Z");

const BRUNO = { id: BRUNO_USER_ID, email: `${BRUNO_USER_ID}@example.com` };

const seedClaim = Effect.gen(function* () {
  const teamId = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);

  yield* TestClock.setTime(NOW);

  const created = yield* createHostConnection({ paid: BRUNO_PAID, teamId, backfill: "days30" });
  const nonce = yield* claimConnectInvite(created.invite.token);

  return {
    connectionId: created.connection.id,
    token: created.invite.token,
    nonce,
    cookieHeader: `${CONNECT_INVITE_COOKIE}=${nonce}`,
  };
});

describe("joinConvertedWorkspace", () => {
  it.effect("joins the new workspace as a peer and captures the conversion", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const { connectionId, token, nonce, cookieHeader } = yield* seedClaim;

      const joined = yield* joinConvertedWorkspace({
        cookieHeader,
        workspace: { organizationId: SANDBOX_ORG_ID, organizationName: "Sandbox", user: BRUNO },
      });

      expect(Option.isSome(joined)).toBe(true);

      const peer = yield* db.teamConnectionPeer.findFirstOrThrow({
        where: { connectionId, organizationId: SANDBOX_ORG_ID },
        include: { team: true },
      });

      expect(peer).toMatchObject({
        role: "peer",
        kind: "reintersect",
        status: "active",
        backfill: "days30",
        team: { name: "Launch partners", orgId: SANDBOX_ORG_ID },
      });
      expect(yield* db.connectInvite.findUniqueOrThrow({ where: { id: token } })).toMatchObject({
        consumedByPeerId: peer.id,
      });
      expect(yield* readConnectInviteClaim(nonce)).toStrictEqual(Option.none());

      const captures = yield* posthog.getCapturedEvents;

      expect(
        captures.filter(({ event }) => event === "circle_connection_peer_joined"),
      ).toMatchObject([
        {
          properties: {
            target_connection_id: connectionId,
            peer_kind: "reintersect",
            via: "conversion",
          },
        },
      ]);
      expect(
        captures.filter(({ event }) => event === "connect_workspace_created_from_invite"),
      ).toMatchObject([{ properties: { target_connection_id: connectionId } }]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("leaves the invite usable and does not fail when the join fails", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const { connectionId, token, cookieHeader } = yield* seedClaim;

      const joined = yield* joinConvertedWorkspace({
        cookieHeader,
        workspace: {
          organizationId: REINTERSECT_ORG_ID,
          organizationName: "Reintersect",
          user: BRUNO,
        },
      });

      expect(joined).toStrictEqual(Option.none());
      expect(yield* db.teamConnectionPeer.count({ where: { connectionId } })).toBe(1);
      expect(yield* db.connectInvite.findUniqueOrThrow({ where: { id: token } })).toMatchObject({
        consumedAt: null,
      });

      const captures = yield* posthog.getCapturedEvents;

      expect(
        captures.filter(({ event }) => event === "connect_workspace_created_from_invite"),
      ).toHaveLength(0);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("skips the join when the new workspace has no owner membership", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { connectionId, token, cookieHeader } = yield* seedClaim;

      const joined = yield* joinConvertedWorkspace({
        cookieHeader,
        workspace: {
          organizationId: SANDBOX_ORG_ID,
          organizationName: "Sandbox",
          user: { id: "user-without-membership", email: "nobody@example.com" },
        },
      });

      expect(joined).toStrictEqual(Option.none());
      expect(yield* db.teamConnectionPeer.count({ where: { connectionId } })).toBe(1);
      expect(yield* db.connectInvite.findUniqueOrThrow({ where: { id: token } })).toMatchObject({
        consumedAt: null,
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("does nothing without a claim cookie", () =>
    Effect.gen(function* () {
      const joined = yield* joinConvertedWorkspace({
        cookieHeader: "other=1",
        workspace: { organizationId: SANDBOX_ORG_ID, organizationName: "Sandbox", user: BRUNO },
      });

      expect(joined).toStrictEqual(Option.none());
    }).pipe(Effect.provide(TestLayer)),
  );
});

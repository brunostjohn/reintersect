import { Headers } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { PrismaService } from "@reintersect/database";
import { FABIA_USER_ID, SANDBOX_ORG_ID } from "@reintersect/database/seedIds";
import { ConnectConversionClosedError, ConnectPeerNotFoundError } from "@reintersect/effect/errors";
import { CONNECT_CONVERSION_TRANSITION } from "@reintersect/effect/schema";
import { DiscordEmulatorTestLayer } from "@reintersect/effect/test/discordEmulator";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Array, Duration, Effect, Exit, Layer, TestClock } from "effect";
import { createServerTestLayer } from "#__test__/index";
import { UnauthorizedError } from "#errors/index";
import { CurrentPaid, type Paid } from "#middleware/paid/definition";
import { ConnectRPCLive } from "./handlers";
import { joinAsReintersectPeer } from "./join";
import { createHostConnection } from "./peers";
import { ConnectRPC } from "./rpc";
import { EncryptionTestLayer, makeSlackFake } from "./slackTestFixtures";
import {
  BRUNO_OWNER_FABIA_MEMBER,
  BRUNO_PAID,
  paidAs,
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

const NOW = Date.parse("2026-09-28T12:00:00.000Z");

const TRANSITION_ENDS_AT = new Date(NOW + Duration.toMillis(CONNECT_CONVERSION_TRANSITION));

const chooseAs = (paid: Paid) =>
  ConnectRPC.accessHandler("ChooseConversionPath").pipe(
    Effect.provide(ConnectRPCLive),
    Effect.provideService(CurrentPaid, paid),
  );

const sandboxFabiaPaid = Effect.gen(function* () {
  const db = yield* PrismaService;

  const member = yield* db.member.findFirstOrThrow({
    where: { organizationId: SANDBOX_ORG_ID, userId: FABIA_USER_ID },
  });

  return paidAs({
    memberId: member.id,
    userId: FABIA_USER_ID,
    orgId: SANDBOX_ORG_ID,
    orgName: "Sandbox",
  });
});

const seedTransition = Effect.gen(function* () {
  const db = yield* PrismaService;

  const teamId = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);

  yield* TestClock.setTime(NOW);

  const { connection, invite, hostPeerId } = yield* createHostConnection({
    paid: BRUNO_PAID,
    teamId,
    backfill: "none",
  });
  const slackPeerId = yield* seedSlackPeer({ connectionId: connection.id });
  const paid = yield* sandboxBrunoPaid;
  const { peerId } = yield* joinAsReintersectPeer({ token: invite.token, paid, via: "conversion" });

  yield* db.teamConnectionPeer.update({
    where: { id: peerId },
    data: { convertedFromPeerId: slackPeerId, transitionEndsAt: TRANSITION_ENDS_AT },
  });
  yield* db.connectDelivery.createMany({
    data: Array.map([slackPeerId, peerId], (targetPeerId) => ({
      connectionId: connection.id,
      sourcePeerId: hostPeerId,
      targetPeerId,
      objectKind: "post" as const,
      op: "insert" as const,
      sourceRowId: `row-${targetPeerId}`,
      sourceRootId: `row-${targetPeerId}`,
    })),
  });

  return { connectionId: connection.id, slackPeerId, peerId, paid };
});

const peerState = (id: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamConnectionPeer.findUniqueOrThrow({
      where: { id },
      select: { status: true, statusReason: true, transitionEndsAt: true },
    }),
  );

const deliveryState = (targetPeerId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectDelivery
      .findFirstOrThrow({ where: { targetPeerId }, select: { state: true } })
      .pipe(Effect.map(({ state }) => state)),
  );

const conversionCaptures = Effect.gen(function* () {
  const posthog = yield* PosthogTest;

  const captures = yield* posthog.getCapturedEvents;

  return Array.filter(captures, ({ event }) => event === "connect_conversion_path_chosen");
});

const noticeJobs = Effect.gen(function* () {
  const jobs = yield* BackgroundJobsTest;

  return Array.filter(
    yield* jobs.getScheduledJobs,
    ({ jobId }) => jobId === "connect-conversion-slack-notice",
  );
});

const discordNoticeJobs = Effect.gen(function* () {
  const jobs = yield* BackgroundJobsTest;

  return Array.filter(
    yield* jobs.getScheduledJobs,
    ({ jobId }) => jobId === "connect-conversion-discord-notice",
  );
});

describe("ConnectRPC ChooseConversionPath", () => {
  it.effect("switching to Reintersect ends the Slack peer and schedules its final notice", () =>
    Effect.gen(function* () {
      const { connectionId, slackPeerId, peerId, paid } = yield* seedTransition;
      const choose = yield* chooseAs(paid);

      expect(yield* choose({ peerId, choice: "reintersect" }, Headers.empty)).toStrictEqual({
        choice: "reintersect",
      });
      expect(yield* peerState(slackPeerId)).toMatchObject({
        status: "disconnected",
        statusReason: "converted",
      });
      expect(yield* peerState(peerId)).toStrictEqual({
        status: "active",
        statusReason: null,
        transitionEndsAt: null,
      });
      expect(yield* deliveryState(slackPeerId)).toBe("cancelled");
      expect(yield* deliveryState(peerId)).toBe("pending");
      expect(yield* noticeJobs).toMatchObject([
        {
          payload: { chatPeerId: slackPeerId, convertedPeerId: peerId },
          idempotencyKey: slackPeerId,
        },
      ]);
      expect(yield* conversionCaptures).toMatchObject([
        {
          properties: {
            target_connection_id: connectionId,
            provider: "slack",
            choice: "reintersect",
            by: "admin",
          },
        },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("switching to Reintersect from a Discord peer schedules the Discord notice", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { connectionId, slackPeerId, peerId, paid } = yield* seedTransition;

      yield* db.teamConnectionPeer.update({
        where: { id: slackPeerId },
        data: { kind: "discord" },
      });

      const choose = yield* chooseAs(paid);

      expect(yield* choose({ peerId, choice: "reintersect" }, Headers.empty)).toStrictEqual({
        choice: "reintersect",
      });
      expect(yield* peerState(slackPeerId)).toMatchObject({
        status: "disconnected",
        statusReason: "converted",
      });
      expect(yield* noticeJobs).toStrictEqual([]);
      expect(yield* discordNoticeJobs).toMatchObject([
        {
          payload: { chatPeerId: slackPeerId, convertedPeerId: peerId },
          idempotencyKey: slackPeerId,
        },
      ]);
      expect(yield* conversionCaptures).toMatchObject([
        { properties: { target_connection_id: connectionId, provider: "discord" } },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("staying in Slack makes the converted copy read-only and keeps Slack syncing", () =>
    Effect.gen(function* () {
      const { connectionId, slackPeerId, peerId, paid } = yield* seedTransition;
      const choose = yield* chooseAs(paid);

      expect(yield* choose({ peerId, choice: "stay" }, Headers.empty)).toStrictEqual({
        choice: "stay",
      });
      expect(yield* peerState(peerId)).toStrictEqual({
        status: "disconnected",
        statusReason: "stayed_on_chat",
        transitionEndsAt: null,
      });
      expect(yield* peerState(slackPeerId)).toMatchObject({ status: "active", statusReason: null });
      expect(yield* deliveryState(peerId)).toBe("cancelled");
      expect(yield* deliveryState(slackPeerId)).toBe("pending");
      expect(yield* noticeJobs).toStrictEqual([]);
      expect(yield* conversionCaptures).toMatchObject([
        {
          properties: {
            target_connection_id: connectionId,
            provider: "slack",
            choice: "stay",
            by: "admin",
          },
        },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("refuses host members, members who are not admins and unknown peers", () =>
    Effect.gen(function* () {
      const { slackPeerId, peerId } = yield* seedTransition;
      const asHost = yield* chooseAs(BRUNO_PAID);
      const asMember = yield* chooseAs(yield* sandboxFabiaPaid);
      const asAdmin = yield* chooseAs(yield* sandboxBrunoPaid);

      expect(yield* Effect.exit(asHost({ peerId, choice: "stay" }, Headers.empty))).toStrictEqual(
        Exit.fail(
          new UnauthorizedError({
            message: "Only the converted workspace can choose where the conversation continues",
          }),
        ),
      );
      expect(
        yield* Effect.exit(asMember({ peerId, choice: "reintersect" }, Headers.empty)),
      ).toStrictEqual(
        Exit.fail(
          new UnauthorizedError({
            message: "Only workspace owners and admins can choose where the conversation continues",
          }),
        ),
      );
      expect(
        yield* Effect.exit(asAdmin({ peerId: "missing-peer", choice: "stay" }, Headers.empty)),
      ).toStrictEqual(Exit.fail(new ConnectPeerNotFoundError()));
      expect(yield* peerState(peerId)).toMatchObject({
        status: "active",
        transitionEndsAt: TRANSITION_ENDS_AT,
      });
      expect(yield* peerState(slackPeerId)).toMatchObject({ status: "active" });
      expect(yield* conversionCaptures).toStrictEqual([]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("closes the choice after the deadline and after the first choice", () =>
    Effect.gen(function* () {
      const first = yield* seedTransition;
      const choose = yield* chooseAs(first.paid);

      yield* choose({ peerId: first.peerId, choice: "stay" }, Headers.empty);

      const repeated = yield* Effect.exit(
        choose({ peerId: first.peerId, choice: "reintersect" }, Headers.empty),
      );
      const second = yield* seedTransition;

      yield* TestClock.adjust(Duration.days(31));

      const late = yield* Effect.exit(
        choose({ peerId: second.peerId, choice: "reintersect" }, Headers.empty),
      );

      expect(repeated).toStrictEqual(Exit.fail(new ConnectConversionClosedError()));
      expect(late).toStrictEqual(Exit.fail(new ConnectConversionClosedError()));
      expect(yield* peerState(first.slackPeerId)).toMatchObject({ status: "active" });
      expect(yield* peerState(second.slackPeerId)).toMatchObject({ status: "active" });
      expect(yield* noticeJobs).toStrictEqual([]);
    }).pipe(Effect.provide(TestLayer)),
  );
});

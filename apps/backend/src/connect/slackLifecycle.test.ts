import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { REINTERSECT_ORG_ID, SANDBOX_ORG_ID } from "@reintersect/database/seedIds";
import { CONNECT_PEER_PAUSE } from "@reintersect/effect/schema";
import { Duration, Effect, Layer } from "effect";
import { createServerTestLayer } from "#__test__/index";
import { slackDisconnectedNotice } from "./slackCopy";
import { finalizeSlackPeerDisconnect, revokeInstallation } from "./slackLifecycle";
import {
  connectSlackChannel,
  EncryptionTestLayer,
  makeSlackFake,
  SLACK_BOT_TOKEN,
  SLACK_NOTICE_TS,
  seedSandboxSlackInvite,
  seedSlackInvite,
  slackPostTs,
} from "./slackTestFixtures";

const ServerLayer = createServerTestLayer({ seed: true });

const withSlack = (slack: ReturnType<typeof makeSlackFake>) =>
  Layer.mergeAll(ServerLayer, EncryptionTestLayer, slack.layer);

const disconnect = (peerId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamConnectionPeer.update({ where: { id: peerId }, data: { status: "disconnected" } }),
  );

describe("revokeInstallation", () => {
  it.effect("revokes the installation, pauses its peers for 30 days and wipes the token", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { peer, installationId } = yield* connectSlackChannel("C0GENERAL", seedSlackInvite);

      const first = yield* revokeInstallation({ installationId, reason: "app_uninstalled" });
      const second = yield* revokeInstallation({ installationId, reason: "tokens_revoked" });

      expect(first).toStrictEqual({ revoked: true, pausedPeers: 1 });
      expect(second).toStrictEqual({ revoked: false, pausedPeers: 0 });
      expect(
        yield* db.slackInstallation.findUniqueOrThrow({
          where: { id: installationId },
          include: { secret: true },
        }),
      ).toMatchObject({ status: "revoked", revokedAt: new Date(0), secret: null });
      expect(
        yield* db.teamConnectionPeer.findUniqueOrThrow({ where: { id: peer.id } }),
      ).toMatchObject({
        status: "paused",
        statusReason: "app_uninstalled",
        pausedUntil: new Date(Duration.toMillis(CONNECT_PEER_PAUSE)),
      });
    }).pipe(Effect.provide(withSlack(makeSlackFake()))),
  );
});

describe("finalizeSlackPeerDisconnect", () => {
  it.effect("pins the final notice, unpins the connect notice and revokes the last token", () => {
    const slack = makeSlackFake();

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const { peer, installationId } = yield* connectSlackChannel("C0GENERAL", seedSlackInvite);
      const organization = yield* db.organization.findUniqueOrThrow({
        where: { id: REINTERSECT_ORG_ID },
      });

      yield* disconnect(peer.id);
      yield* finalizeSlackPeerDisconnect({ peerId: peer.id, by: "host" });

      expect(slack.calls.slice(-4)).toStrictEqual([
        {
          method: "postBotMessage",
          channelId: "C0GENERAL",
          token: SLACK_BOT_TOKEN,
          text: slackDisconnectedNotice({
            circleName: "Launch partners",
            workspaceName: organization.name,
          }),
        },
        { method: "pinMessage", channelId: "C0GENERAL", ts: slackPostTs(1) },
        { method: "unpinMessage", channelId: "C0GENERAL", ts: SLACK_NOTICE_TS },
        { method: "revokeToken", token: SLACK_BOT_TOKEN },
      ]);
      expect(
        yield* db.slackInstallation.findUniqueOrThrow({
          where: { id: installationId },
          include: { secret: true },
        }),
      ).toMatchObject({ status: "revoked", secret: null });
      expect(
        yield* db.teamConnectionPeer.findUniqueOrThrow({ where: { id: peer.id } }),
      ).toMatchObject({ status: "disconnected", slackNoticeTs: slackPostTs(1) });
    }).pipe(Effect.provide(withSlack(slack)));
  });

  it.effect("keeps the token while another connection still uses the installation", () => {
    const slack = makeSlackFake();

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const first = yield* connectSlackChannel("C0GENERAL", seedSlackInvite);
      const second = yield* connectSlackChannel("C0RANDOM", seedSlackInvite);

      yield* disconnect(first.peer.id);
      yield* finalizeSlackPeerDisconnect({ peerId: first.peer.id, by: "host" });

      expect(second.installationId).toBe(first.installationId);
      expect(slack.calls.map(({ method }) => method)).not.toContain("revokeToken");
      expect(slack.calls.slice(-3)).toMatchObject([
        { method: "postBotMessage", channelId: "C0GENERAL" },
        { method: "pinMessage", channelId: "C0GENERAL", ts: slackPostTs(2) },
        { method: "unpinMessage", channelId: "C0GENERAL", ts: SLACK_NOTICE_TS },
      ]);
      expect(
        yield* db.slackInstallation.findUniqueOrThrow({
          where: { id: first.installationId },
          include: { secret: true },
        }),
      ).toMatchObject({ status: "active", secret: { installationId: first.installationId } });
    }).pipe(Effect.provide(withSlack(slack)));
  });

  it.effect("keeps the token while another workspace's installation for the team uses it", () => {
    const slack = makeSlackFake();

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const host = yield* connectSlackChannel("C0GENERAL", seedSlackInvite);
      const sandbox = yield* connectSlackChannel("C0RANDOM", seedSandboxSlackInvite);

      yield* disconnect(host.peer.id);
      yield* finalizeSlackPeerDisconnect({ peerId: host.peer.id, by: "host" });

      const installations = yield* db.slackInstallation.findMany({
        where: { slackTeamId: "T0ACME" },
        include: { secret: true },
      });

      expect(sandbox.installationId).not.toBe(host.installationId);
      expect(slack.calls.map(({ method }) => method)).not.toContain("revokeToken");
      expect(installations).toHaveLength(2);
      expect(installations.find(({ id }) => id === host.installationId)).toMatchObject({
        organizationId: REINTERSECT_ORG_ID,
        status: "revoked",
        secret: null,
      });
      expect(installations.find(({ id }) => id === sandbox.installationId)).toMatchObject({
        organizationId: SANDBOX_ORG_ID,
        status: "active",
        secret: { installationId: sandbox.installationId },
      });

      yield* disconnect(sandbox.peer.id);
      yield* finalizeSlackPeerDisconnect({ peerId: sandbox.peer.id, by: "host" });

      expect(slack.calls.filter(({ method }) => method === "revokeToken")).toStrictEqual([
        { method: "revokeToken", token: SLACK_BOT_TOKEN },
      ]);
      expect(
        yield* db.slackInstallation.findUniqueOrThrow({ where: { id: sandbox.installationId } }),
      ).toMatchObject({ status: "revoked" });
    }).pipe(Effect.provide(withSlack(slack)));
  });

  it.effect("does nothing for a Reintersect peer", () => {
    const slack = makeSlackFake();

    return Effect.gen(function* () {
      const { hostPeerId } = yield* seedSlackInvite;

      yield* finalizeSlackPeerDisconnect({ peerId: hostPeerId, by: "host" });

      expect(slack.calls).toStrictEqual([]);
    }).pipe(Effect.provide(withSlack(slack)));
  });
});

import { describe, expect, it } from "@effect/vitest";
import { Duration, Effect, Exit, TestClock } from "effect";
import { ConnectAlreadyConnectedError } from "#errors/index";
import { CONNECT_PEER_PAUSE } from "#schema/connect";
import { assertNoActiveChatPeer, pauseChatPeer, revokeChatInstallation } from "./chatPeers";
import { makeChatTestDatabase } from "./chatTestDatabase";

const NOW_MS = Date.parse("2026-10-04T12:00:00.000Z");

const peer = (id: string, kind: string, status: string) => ({
  id,
  connectionId: "conn_1",
  kind,
  status,
  chatInstallationId: kind === "reintersect" ? null : "inst_1",
});

describe("assertNoActiveChatPeer", () => {
  it.effect("refuses a second chat peer while a Slack or Discord peer is live", () =>
    Effect.gen(function* () {
      const slack = makeChatTestDatabase({ peers: [peer("slack_1", "slack", "active")] });
      const discord = makeChatTestDatabase({ peers: [peer("discord_1", "discord", "invited")] });

      expect(
        yield* Effect.exit(assertNoActiveChatPeer("conn_1").pipe(Effect.provide(slack.layer))),
      ).toStrictEqual(Exit.fail(new ConnectAlreadyConnectedError()));
      expect(
        yield* Effect.exit(assertNoActiveChatPeer("conn_1").pipe(Effect.provide(discord.layer))),
      ).toStrictEqual(Exit.fail(new ConnectAlreadyConnectedError()));
    }),
  );

  it.effect("allows a new chat peer when the only chat peer is paused or ended", () => {
    const database = makeChatTestDatabase({
      peers: [
        peer("host_1", "reintersect", "active"),
        peer("slack_1", "slack", "paused"),
        peer("discord_1", "discord", "disconnected"),
      ],
    });

    return Effect.gen(function* () {
      expect(yield* Effect.exit(assertNoActiveChatPeer("conn_1"))).toStrictEqual(Exit.void);
    }).pipe(Effect.provide(database.layer));
  });
});

describe("revokeChatInstallation", () => {
  it.effect("revokes once, pauses the live peers for the pause window and drops the token", () => {
    const database = makeChatTestDatabase({
      installations: [{ id: "inst_1", status: "active", revokedAt: null }],
      peers: [
        peer("slack_1", "slack", "active"),
        peer("discord_1", "discord", "invited"),
        peer("slack_2", "slack", "paused"),
      ],
    });

    return Effect.gen(function* () {
      yield* TestClock.setTime(NOW_MS);

      const first = yield* revokeChatInstallation({ installationId: "inst_1", reason: "gone" });
      const second = yield* revokeChatInstallation({ installationId: "inst_1", reason: "again" });

      expect(first).toStrictEqual({ revoked: true, pausedPeers: 2 });
      expect(second).toStrictEqual({ revoked: false, pausedPeers: 0 });
      expect(database.state.installations).toStrictEqual([
        { id: "inst_1", status: "revoked", revokedAt: new Date(NOW_MS) },
      ]);
      expect(database.state.secrets).toStrictEqual([]);
      expect(
        database.state.peers.map(({ id, status, statusReason, pausedUntil }) => ({
          id,
          status,
          statusReason,
          pausedUntil,
        })),
      ).toStrictEqual([
        {
          id: "slack_1",
          status: "paused",
          statusReason: "gone",
          pausedUntil: new Date(NOW_MS + Duration.toMillis(CONNECT_PEER_PAUSE)),
        },
        {
          id: "discord_1",
          status: "paused",
          statusReason: "gone",
          pausedUntil: new Date(NOW_MS + Duration.toMillis(CONNECT_PEER_PAUSE)),
        },
        { id: "slack_2", status: "paused", statusReason: undefined, pausedUntil: undefined },
      ]);
    }).pipe(Effect.provide(database.layer));
  });
});

describe("pauseChatPeer", () => {
  it.effect("pauses one live chat peer for the pause window and leaves the rest alone", () => {
    const database = makeChatTestDatabase({
      peers: [
        peer("host_1", "reintersect", "active"),
        peer("discord_1", "discord", "active"),
        peer("slack_1", "slack", "active"),
      ],
    });

    return Effect.gen(function* () {
      yield* TestClock.setTime(NOW_MS);

      const paused = yield* pauseChatPeer({ peerId: "discord_1", reason: "channel_deleted" });
      const again = yield* pauseChatPeer({ peerId: "discord_1", reason: "again" });
      const host = yield* pauseChatPeer({ peerId: "host_1", reason: "channel_deleted" });

      expect([paused, again, host]).toStrictEqual([true, false, false]);
      expect(
        database.state.peers.map(({ id, status, statusReason, pausedUntil }) => ({
          id,
          status,
          statusReason,
          pausedUntil,
        })),
      ).toStrictEqual([
        { id: "host_1", status: "active", statusReason: undefined, pausedUntil: undefined },
        {
          id: "discord_1",
          status: "paused",
          statusReason: "channel_deleted",
          pausedUntil: new Date(NOW_MS + Duration.toMillis(CONNECT_PEER_PAUSE)),
        },
        { id: "slack_1", status: "active", statusReason: undefined, pausedUntil: undefined },
      ]);
    }).pipe(Effect.provide(database.layer));
  });
});

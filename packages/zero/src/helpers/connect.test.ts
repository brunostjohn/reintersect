import type { ConnectPeerStatus } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID, FRENS_TEAM_ID, PrismaService } from "@reintersect/database";
import { CONNECT_ENDED_PEER_STATUSES } from "@reintersect/effect/schema";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL } from "#__test__/index";
import { builder } from "#builder";
import { isDisconnectedPeerTeam } from "#helpers/index";

interface SeedPeersOptions {
  ownRole: "host" | "peer";
  ownStatus: ConnectPeerStatus;
  otherRole: "host" | "peer";
  otherStatus: ConnectPeerStatus;
}

const seedPeers = Effect.fn("test.seedPeers")(function* ({
  ownRole,
  ownStatus,
  otherRole,
  otherStatus,
}: SeedPeersOptions) {
  const db = yield* PrismaService;

  const connection = yield* db.teamConnection.create({
    data: { status: "active", secret: { create: { linkNonce: createId() } } },
  });

  yield* db.teamConnectionPeer.createMany({
    data: [
      {
        connectionId: connection.id,
        kind: "reintersect",
        role: ownRole,
        status: ownStatus,
        teamId: ALL_HANDS_TEAM_ID,
        displayName: "Acme",
      },
      {
        connectionId: connection.id,
        kind: "reintersect",
        role: otherRole,
        status: otherStatus,
        teamId: otherStatus === "gone" ? null : FRENS_TEAM_ID,
        displayName: "Reintersect",
      },
    ],
  });
});

const readOnlyCopy = () =>
  runZQL(isDisconnectedPeerTeam(ALL_HANDS_TEAM_ID)(builder.teamConnectionPeer).one());

describe("isDisconnectedPeerTeam", () => {
  it.effect.each(CONNECT_ENDED_PEER_STATUSES)("matches a peer copy that is %s itself", (status) =>
    Effect.gen(function* () {
      yield* seedPeers({
        ownRole: "peer",
        ownStatus: status,
        otherRole: "host",
        otherStatus: "active",
      });

      expect((yield* readOnlyCopy())?.teamId).toBe(ALL_HANDS_TEAM_ID);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect.each(CONNECT_ENDED_PEER_STATUSES)(
    "matches a live peer copy once the host is %s",
    (status) =>
      Effect.gen(function* () {
        yield* seedPeers({
          ownRole: "peer",
          ownStatus: "active",
          otherRole: "host",
          otherStatus: status,
        });

        expect((yield* readOnlyCopy())?.teamId).toBe(ALL_HANDS_TEAM_ID);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("leaves a peer copy writable while it and its host are live", () =>
    Effect.gen(function* () {
      yield* seedPeers({
        ownRole: "peer",
        ownStatus: "paused",
        otherRole: "host",
        otherStatus: "active",
      });

      expect(yield* readOnlyCopy()).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("keeps the host circle writable after its peer disconnects", () =>
    Effect.gen(function* () {
      yield* seedPeers({
        ownRole: "host",
        ownStatus: "active",
        otherRole: "peer",
        otherStatus: "disconnected",
      });

      expect(yield* readOnlyCopy()).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("ignores another peer leaving the connection", () =>
    Effect.gen(function* () {
      yield* seedPeers({
        ownRole: "peer",
        ownStatus: "active",
        otherRole: "peer",
        otherStatus: "revoked",
      });

      expect(yield* readOnlyCopy()).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

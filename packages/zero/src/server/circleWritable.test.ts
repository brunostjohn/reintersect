import type { ConnectPeerStatus } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID, FRENS_TEAM_ID, PrismaService } from "@reintersect/database";
import { ConnectCircleReadOnlyError } from "@reintersect/effect/errors";
import { Effect, Exit } from "effect";
import { createAllDbsLayer } from "#__test__/index";
import { assertCircleWritableViaPrisma } from "./circleWritable";

interface ConnectOptions {
  readonly host: ConnectPeerStatus;
  readonly peer: ConnectPeerStatus;
}

const connectFrensToAllHands = Effect.fn("test.connectFrensToAllHands")(function* ({
  host,
  peer,
}: ConnectOptions) {
  const db = yield* PrismaService;

  const connection = yield* db.teamConnection.create({
    data: { status: "active", secret: { create: { linkNonce: createId() } } },
  });

  yield* db.teamConnectionPeer.createMany({
    data: [
      {
        connectionId: connection.id,
        kind: "reintersect",
        role: "host",
        status: host,
        teamId: host === "gone" ? null : FRENS_TEAM_ID,
        displayName: "Northwind",
      },
      {
        connectionId: connection.id,
        kind: "reintersect",
        role: "peer",
        status: peer,
        teamId: ALL_HANDS_TEAM_ID,
        displayName: "Reintersect",
      },
    ],
  });
});

const READ_ONLY = Exit.fail(new ConnectCircleReadOnlyError());

const WRITABLE = Exit.succeed(undefined);

describe("[zero.server] assertCircleWritableViaPrisma", () => {
  it.effect(
    "lets a circle without a connection write",
    Effect.fn(
      function* () {
        const result = yield* assertCircleWritableViaPrisma(ALL_HANDS_TEAM_ID).pipe(Effect.exit);

        expect(result).toStrictEqual(WRITABLE);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lets both sides of a live connection write",
    Effect.fn(
      function* () {
        yield* connectFrensToAllHands({ host: "active", peer: "active" });

        const results = yield* Effect.all({
          peer: assertCircleWritableViaPrisma(ALL_HANDS_TEAM_ID).pipe(Effect.exit),
          host: assertCircleWritableViaPrisma(FRENS_TEAM_ID).pipe(Effect.exit),
        });

        expect(results).toStrictEqual({ peer: WRITABLE, host: WRITABLE });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect.each([
    { host: "active", peer: "disconnected" },
    { host: "active", peer: "revoked" },
    { host: "disconnected", peer: "active" },
    { host: "gone", peer: "active" },
  ] as const)(
    "refuses the peer copy (host $host, peer $peer) and keeps the host circle writable",
    (peers) =>
      Effect.gen(function* () {
        yield* connectFrensToAllHands(peers);

        const results = yield* Effect.all({
          peer: assertCircleWritableViaPrisma(ALL_HANDS_TEAM_ID).pipe(Effect.exit),
          host: assertCircleWritableViaPrisma(FRENS_TEAM_ID).pipe(Effect.exit),
        });

        expect(results).toStrictEqual({ peer: READ_ONLY, host: WRITABLE });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

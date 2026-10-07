import { createHash } from "node:crypto";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option, TestClock } from "effect";
import {
  CONNECTION_ID,
  connectTestLayer,
  SLACK_PEER_ID,
  seedConnection,
} from "#connect/testFixtures";
import { ConnectViewerSessionPrune } from "#jobs/connectViewerSessionPrune";

const NOW = Date.parse("2026-10-04T12:00:00.000Z");

const LINK_NONCE = "nonce";

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

interface SeedSessionOptions {
  readonly id: string;
  readonly expiresAt: Date;
  readonly revokedAt?: Date;
  readonly linkNonce?: string;
}

const seedSession = ({ id, expiresAt, revokedAt, linkNonce = LINK_NONCE }: SeedSessionOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectViewerSession.create({
      data: {
        id,
        tokenHash: sha256(id),
        connectionId: CONNECTION_ID,
        peerId: SLACK_PEER_ID,
        provider: "slack",
        externalUserId: "U1",
        displayName: "Ada",
        linkNonceHash: sha256(linkNonce),
        expiresAt,
        revokedAt,
      },
    }),
  );

const remainingSessions = Effect.flatMap(PrismaService, (db) =>
  db.connectViewerSession.findMany({ orderBy: { id: "asc" }, select: { id: true } }),
);

describe("ConnectViewerSessionPrune", () => {
  it.effect("deletes expired, revoked and rotated-away sessions and keeps live ones", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);
      yield* seedConnection;
      yield* seedSession({ id: "expired", expiresAt: new Date(NOW) });
      yield* seedSession({ id: "live", expiresAt: new Date(NOW + 1) });
      yield* seedSession({
        id: "revoked",
        expiresAt: new Date(NOW + 86_400_000),
        revokedAt: new Date(NOW - 1),
      });
      yield* seedSession({
        id: "rotated",
        expiresAt: new Date(NOW + 86_400_000),
        linkNonce: "nonce-before-rotation",
      });

      yield* ConnectViewerSessionPrune.run({}, Option.none());

      expect(Array.map(yield* remainingSessions, ({ id }) => id)).toEqual(["live"]);
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("is a no-op when every session is live", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);
      yield* seedConnection;
      yield* seedSession({ id: "live", expiresAt: new Date(NOW + 1) });

      yield* ConnectViewerSessionPrune.run({}, Option.none());

      expect(yield* remainingSessions).toHaveLength(1);
    }).pipe(Effect.provide(connectTestLayer)),
  );
});

import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Duration, Effect, Schema } from "effect";
import { acquireLaneLease, mintLaneOwner, releaseLaneLease, renewLaneLease } from "#connect/lease";
import {
  connectTestLayer,
  OTHER_OWNER,
  seedConnection,
  TARGET_PEER_ID,
} from "#connect/testFixtures";
import { CONNECT_LANE_LEASE } from "#connect/types";

const OWNER = "this-host:1:xyz";

const LEASE_SECONDS = Duration.toSeconds(CONNECT_LANE_LEASE);

const lease = (owner: string) => ({ peerId: TARGET_PEER_ID, owner });

const targetLease = Effect.flatMap(PrismaService, (db) =>
  db.connectLaneLease.findUnique({ where: { peerId: TARGET_PEER_ID } }),
);

const remainingSeconds = Effect.gen(function* () {
  const db = yield* PrismaService;

  const rows = yield* db.$queryRaw(Prisma.sql`
    SELECT extract(epoch FROM "leaseUntil" - now())::float8 AS "remaining"
    FROM "ConnectLaneLease"
    WHERE "peerId" = ${TARGET_PEER_ID}
  `);
  const [{ remaining }] = yield* Schema.decodeUnknown(
    Schema.Tuple(Schema.Struct({ remaining: Schema.Number })),
  )(rows);

  return remaining;
});

describe("connect lane lease", () => {
  it.effect("lets only one owner hold a lane", () =>
    Effect.gen(function* () {
      yield* seedConnection;

      const first = yield* acquireLaneLease(lease(OWNER));
      const second = yield* acquireLaneLease(lease(OTHER_OWNER));
      const held = yield* targetLease;

      expect(first).toBe(true);
      expect(second).toBe(false);
      expect(held?.owner).toBe(OWNER);
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("holds the lane for the full lease", () =>
    Effect.gen(function* () {
      yield* seedConnection;
      yield* acquireLaneLease(lease(OWNER));

      const remaining = yield* remainingSeconds;

      expect(remaining).toBeGreaterThan(LEASE_SECONDS - 60);
      expect(remaining).toBeLessThanOrEqual(LEASE_SECONDS);
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("renews only for the holder", () =>
    Effect.gen(function* () {
      yield* seedConnection;
      yield* acquireLaneLease(lease(OWNER));

      const holder = yield* renewLaneLease(lease(OWNER));
      const stranger = yield* renewLaneLease(lease(OTHER_OWNER));

      expect(holder).toBe(true);
      expect(stranger).toBe(false);
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("releases only for the holder, then frees the lane", () =>
    Effect.gen(function* () {
      yield* seedConnection;
      yield* acquireLaneLease(lease(OWNER));
      yield* releaseLaneLease(lease(OTHER_OWNER));

      const stillHeld = yield* acquireLaneLease(lease(OTHER_OWNER));

      yield* releaseLaneLease(lease(OWNER));

      const afterRelease = yield* acquireLaneLease(lease(OTHER_OWNER));
      const held = yield* targetLease;

      expect(stillHeld).toBe(false);
      expect(afterRelease).toBe(true);
      expect(held?.owner).toBe(OTHER_OWNER);
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("deletes the lease row on release", () =>
    Effect.gen(function* () {
      yield* seedConnection;
      yield* acquireLaneLease(lease(OWNER));
      yield* releaseLaneLease(lease(OWNER));

      const held = yield* targetLease;

      expect(held).toBeNull();
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("takes over an expired lease held by another owner", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedConnection;
      yield* db.$executeRaw(Prisma.sql`
        INSERT INTO "ConnectLaneLease" ("peerId", "owner", "leaseUntil")
        VALUES (${TARGET_PEER_ID}, ${OTHER_OWNER}, now() - interval '1 second')
      `);

      const acquired = yield* acquireLaneLease(lease(OWNER));
      const staleRenewal = yield* renewLaneLease(lease(OTHER_OWNER));
      const held = yield* targetLease;
      const remaining = yield* remainingSeconds;

      expect(acquired).toBe(true);
      expect(staleRenewal).toBe(false);
      expect(held?.owner).toBe(OWNER);
      expect(remaining).toBeGreaterThan(LEASE_SECONDS - 60);
    }).pipe(Effect.provide(connectTestLayer)),
  );

  it.effect("mints distinct owners", () =>
    Effect.gen(function* () {
      const first = yield* mintLaneOwner;
      const second = yield* mintLaneOwner;

      expect(first).toMatch(/^.+:\d+:[0-9a-z]+$/);
      expect(first).not.toBe(second);
    }),
  );
});

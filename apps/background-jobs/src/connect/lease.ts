import type { LaneLeaseOptions } from "#connect/types";
import { hostname } from "node:os";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Duration, Effect, Random } from "effect";
import { CONNECT_LANE_LEASE } from "#connect/types";

const LEASE_SECONDS = Duration.toSeconds(CONNECT_LANE_LEASE);

export const mintLaneOwner = Effect.map(
  Random.nextIntBetween(0, 0x7f_ff_ff_ff),
  (random) => `${hostname()}:${process.pid}:${random.toString(36)}`,
);

export const acquireLaneLease = Effect.fn("connect.lane.lease.acquire")(function* ({
  peerId,
  owner,
}: LaneLeaseOptions) {
  const db = yield* PrismaService;

  const written = yield* db.$executeRaw(Prisma.sql`
    INSERT INTO "ConnectLaneLease" ("peerId", "owner", "leaseUntil")
    VALUES (${peerId}, ${owner}, now() + ${LEASE_SECONDS}::int * interval '1 second')
    ON CONFLICT ("peerId") DO UPDATE
    SET "owner" = EXCLUDED."owner", "leaseUntil" = EXCLUDED."leaseUntil"
    WHERE "ConnectLaneLease"."leaseUntil" < now() OR "ConnectLaneLease"."owner" = EXCLUDED."owner"
  `);

  return written > 0;
});

export const renewLaneLease = Effect.fn("connect.lane.lease.renew")(function* ({
  peerId,
  owner,
}: LaneLeaseOptions) {
  const db = yield* PrismaService;

  const updated = yield* db.$executeRaw(Prisma.sql`
    UPDATE "ConnectLaneLease"
    SET "leaseUntil" = now() + ${LEASE_SECONDS}::int * interval '1 second'
    WHERE "peerId" = ${peerId} AND "owner" = ${owner}
  `);

  return updated > 0;
});

export const releaseLaneLease = Effect.fn("connect.lane.lease.release")(function* ({
  peerId,
  owner,
}: LaneLeaseOptions) {
  const db = yield* PrismaService;

  yield* db.$executeRaw(Prisma.sql`
    DELETE FROM "ConnectLaneLease"
    WHERE "peerId" = ${peerId} AND "owner" = ${owner}
  `);
});

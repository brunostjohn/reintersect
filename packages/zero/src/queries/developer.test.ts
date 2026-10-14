import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL } from "#__test__/index";
import { developerQueries } from "#queries/developer";

describe("developer.apiKeys", () => {
  it.effect(
    "returns only API keys owned by the injected user",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const brunoKey = yield* db.apikey.create({
          data: {
            key: "bruno-key-hash",
            metadata: JSON.stringify({ access: "read", memberId: BRUNO_MEMBER_ID }),
            name: "Bruno key",
            userId: BRUNO_USER_ID,
          },
        });
        const fabiaKey = yield* db.apikey.create({
          data: {
            key: "fabia-key-hash",
            metadata: JSON.stringify({ access: "readWrite", memberId: FABIA_MEMBER_ID }),
            name: "Fabia key",
            userId: FABIA_USER_ID,
          },
        });

        const brunoKeys = yield* runZQL(
          developerQueries.apiKeys.fn({
            args: {},
            ctx: {
              memberId: BRUNO_MEMBER_ID,
              orgId: REINTERSECT_ORG_ID,
              userId: BRUNO_USER_ID,
            },
          }),
        );
        const fabiaKeys = yield* runZQL(
          developerQueries.apiKeys.fn({
            args: {},
            ctx: {
              memberId: FABIA_MEMBER_ID,
              orgId: REINTERSECT_ORG_ID,
              userId: FABIA_USER_ID,
            },
          }),
        );

        expect(brunoKeys).toHaveLength(1);
        expect(brunoKeys[0]?.id).toBe(brunoKey.id);
        expect(brunoKeys[0]?.id).not.toBe(fabiaKey.id);
        expect(fabiaKeys).toHaveLength(1);
        expect(fabiaKeys[0]?.id).toBe(fabiaKey.id);
        expect(fabiaKeys[0]?.id).not.toBe(brunoKey.id);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "leaves soft-deleted keys out while keeping their record",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const kept = yield* db.apikey.create({
          data: {
            enabled: false,
            key: "kept-key-hash",
            metadata: JSON.stringify({ access: "read", memberId: BRUNO_MEMBER_ID }),
            name: "Revoked key",
            userId: BRUNO_USER_ID,
          },
        });
        const hidden = yield* db.apikey.create({
          data: {
            deletedAt: new Date("2026-10-12T09:00:00.000Z"),
            deletedByMemberId: BRUNO_MEMBER_ID,
            enabled: false,
            key: "hidden-key-hash",
            metadata: JSON.stringify({ access: "read", memberId: BRUNO_MEMBER_ID }),
            name: "Deleted key",
            userId: BRUNO_USER_ID,
          },
        });

        const keys = yield* runZQL(
          developerQueries.apiKeys.fn({
            args: {},
            ctx: {
              memberId: BRUNO_MEMBER_ID,
              orgId: REINTERSECT_ORG_ID,
              userId: BRUNO_USER_ID,
            },
          }),
        );

        expect(keys.map(({ id }) => id)).toEqual([kept.id]);
        expect(yield* db.apikey.count({ where: { id: hidden.id } })).toBe(1);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

import { Headers, KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { REINTERSECT_ORG_ID } from "@reintersect/database/seedIds";
import { Drizzle } from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { createServerTestLayer } from "#__test__/index";
import { CurrentOrgAndMember } from "#middleware/org/definition";
import { WorkspaceRPC } from "#rpc";
import { WorkspaceRPCLive } from "./workspaceRpc";

vi.mock("#db", () => ({
  createRedis: () => ({}),
  drizzle: {},
  getRedisClient: () => ({}),
  prisma: {},
  redis: {},
}));

vi.mock("#services/index", async () => {
  const effect = await import("effect");

  class BetterAuthTestTag extends effect.Context.Tag("BetterAuthTestTag")<
    BetterAuthTestTag,
    unknown
  >() {}

  return { BetterAuth: BetterAuthTestTag };
});

const TestLayer = createServerTestLayer({ seed: true });

const CURRENT = { org: { id: REINTERSECT_ORG_ID, name: "Reintersect" } } as never;

const UnusedHandlerServices = Layer.mergeAll(
  KeyValueStore.layerMemory,
  Layer.succeed(Drizzle, {} as never),
);

describe("WorkspaceEnsureReferralCode", () => {
  it.effect("creates the current workspace's referral code once", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const ensure = yield* WorkspaceRPC.accessHandler("WorkspaceEnsureReferralCode").pipe(
        Effect.provide(Layer.provideMerge(WorkspaceRPCLive, UnusedHandlerServices)),
      );
      const ensureForCurrent = ensure(undefined, Headers.empty).pipe(
        Effect.provideService(CurrentOrgAndMember, CURRENT),
      );

      yield* ensureForCurrent;
      yield* ensureForCurrent;

      expect(
        yield* db.inviteCode.findMany({
          where: { organizationId: REINTERSECT_ORG_ID },
          select: { maxUses: true, useCount: true },
        }),
      ).toStrictEqual([{ maxUses: 3, useCount: 0 }]);
    }).pipe(Effect.provide(TestLayer)),
  );
});

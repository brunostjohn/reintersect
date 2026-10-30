import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { REINTERSECT_ORG_ID } from "@reintersect/database/seedIds";
import { AnalyticsTestLayer } from "@reintersect/effect/test";
import { Effect, Layer } from "effect";
import { discordAdmin, pglitePrismaLayer } from "#chatImport/discord/testing";
import { ensureActiveImport } from "./start";

const testLayer = () => Layer.mergeAll(pglitePrismaLayer(), AnalyticsTestLayer);

describe("ensureActiveImport", () => {
  it.effect.each(["slack", "discord"] as const)(
    "starts a %s import with the 90 day window on a workspace without a paid plan",
    (provider) =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.subscription.deleteMany({ where: { referenceId: REINTERSECT_ORG_ID } });
        yield* db.subscription.create({
          data: {
            id: "chat-import-start-trialing",
            plan: "team",
            referenceId: REINTERSECT_ORG_ID,
            status: "trialing",
            trialEnd: new Date(Date.now() + 86_400_000),
          },
        });

        const created = yield* ensureActiveImport({
          paid: discordAdmin,
          provider,
          source: "oauth",
        });

        expect(created).toMatchObject({ provider, windowDays: 90 });
      }).pipe(Effect.provide(testLayer())),
  );
});

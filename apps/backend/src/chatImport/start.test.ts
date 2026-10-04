import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { REINTERSECT_ORG_ID } from "@reintersect/database/seedIds";
import { AnalyticsTestLayer } from "@reintersect/effect/test";
import { Effect, Layer } from "effect";
import { discordAdmin, pglitePrismaLayer } from "#chatImport/discord/testing";
import { ensureActiveImport } from "./start";

const testLayer = () => Layer.mergeAll(pglitePrismaLayer(), AnalyticsTestLayer);

const useSubscription = (status: "active" | "trialing") =>
  Effect.flatMap(PrismaService, (db) =>
    db.subscription.deleteMany({ where: { referenceId: REINTERSECT_ORG_ID } }).pipe(
      Effect.andThen(
        db.subscription.create({
          data: {
            id: `chat-import-start-${status}`,
            plan: "team",
            referenceId: REINTERSECT_ORG_ID,
            status,
            trialEnd: new Date(Date.now() + 86_400_000),
          },
        }),
      ),
    ),
  );

describe("ensureActiveImport", () => {
  it.effect.each(["slack", "discord"] as const)(
    "starts a %s import with the 30 day window on a workspace without a paid plan",
    (provider) =>
      Effect.gen(function* () {
        yield* useSubscription("trialing");

        const created = yield* ensureActiveImport({
          paid: discordAdmin,
          provider,
          source: "oauth",
        });

        expect(created).toMatchObject({ provider, windowDays: 30 });
      }).pipe(Effect.provide(testLayer())),
  );

  it.effect.each(["slack", "discord"] as const)(
    "starts a %s import with the 90 day window on a paid workspace",
    (provider) =>
      Effect.gen(function* () {
        yield* useSubscription("active");

        const created = yield* ensureActiveImport({
          paid: discordAdmin,
          provider,
          source: "oauth",
        });

        expect(created).toMatchObject({ provider, windowDays: 90 });
      }).pipe(Effect.provide(testLayer())),
  );
});

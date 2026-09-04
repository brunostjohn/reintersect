import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { AnalyticsTestLayer } from "#testFixtures/analytics";
import { PosthogTest } from "#testFixtures/posthog";
import { recordRefreshFailure } from "./persistCredentials";

const prisma = Layer.succeed(PrismaService, {
  integrationConnection: { updateMany: () => Effect.succeed({ count: 1 }) },
  member: {
    findUnique: () => Effect.succeed({ userId: "user", organizationId: "workspace" }),
  },
} as unknown as PrismaService);

describe("connection refresh analytics", () => {
  it.effect("classifies the rejected provider grant as requiring reauthentication", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* recordRefreshFailure({
        memberId: "member",
        provider: "Github",
        reason: "IntegrationProviderRejectedGrantCause",
      });
      const events = yield* posthog.getCapturedEvents;
      expect(events).toHaveLength(1);
      expect(events[0]?.properties).toMatchObject({ reason: "reauthentication_required" });
    }).pipe(Effect.provide(Layer.merge(prisma, AnalyticsTestLayer))),
  );
});

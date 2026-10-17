import type { EvaluateFeatureFlagOptions } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { PosthogService } from "@reintersect/effect/services/posthog";
import { ConfigProvider, Effect, Layer } from "effect";
import { vi } from "vitest";
import { CALLS_LIVE_FLAG, callsLiveEnabled } from "#calls/live/flag";

const ORGANIZATION_ID = "organization-1";
const ACTING_USER_ID = "user-1";

type FlagCall = readonly [name: string, options: EvaluateFeatureFlagOptions];

const stubLayer = (calls: FlagCall[], answer = true) =>
  Layer.mergeAll(
    Layer.succeed(PosthogService, {
      isFeatureEnabled: (name: string, options: EvaluateFeatureFlagOptions) => {
        calls.push([name, options]);

        return Effect.succeed(answer);
      },
    } as never),
    Layer.succeed(PrismaService, {
      user: { findUnique: () => Effect.succeed({ email: "bruno@reintersect.com" }) },
    } as never),
  );

describe("callsLiveEnabled", () => {
  it("evaluates the calls live flag for the acting person and their email", async () => {
    const calls: FlagCall[] = [];

    vi.stubEnv("APP_ENV", "production");
    vi.resetModules();

    try {
      const [effect, live] = await Promise.all([import("effect"), import("#calls/live/flag")]);
      const enabled = await effect.Effect.runPromise(
        live
          .callsLiveEnabled({ organizationId: ORGANIZATION_ID, userId: ACTING_USER_ID })
          .pipe(effect.Effect.provide(stubLayer(calls))),
      );

      expect(enabled).toBe(true);
    } finally {
      vi.unstubAllEnvs();
      vi.resetModules();
    }

    expect(calls).toStrictEqual([
      [
        CALLS_LIVE_FLAG,
        {
          distinctId: ACTING_USER_ID,
          groups: { organization: ORGANIZATION_ID },
          personProperties: { email: "bruno@reintersect.com" },
        },
      ],
    ]);
    expect(CALLS_LIVE_FLAG).toBe("callsLive");
  });

  it("reports the flag as off when PostHog says so", async () => {
    const calls: FlagCall[] = [];

    vi.stubEnv("APP_ENV", "production");
    vi.resetModules();

    try {
      const [effect, live] = await Promise.all([import("effect"), import("#calls/live/flag")]);
      const enabled = await effect.Effect.runPromise(
        live
          .callsLiveEnabled({ organizationId: ORGANIZATION_ID, userId: ACTING_USER_ID })
          .pipe(effect.Effect.provide(stubLayer(calls, false))),
      );

      expect(enabled).toBe(false);
    } finally {
      vi.unstubAllEnvs();
      vi.resetModules();
    }

    expect(calls.map(([name]) => name)).toStrictEqual([CALLS_LIVE_FLAG]);
  });

  it.effect("stays off under Playwright so no E2E run opens a listener", () =>
    Effect.gen(function* () {
      const calls: FlagCall[] = [];

      const enabled = yield* callsLiveEnabled({
        organizationId: ORGANIZATION_ID,
        userId: ACTING_USER_ID,
      }).pipe(
        Effect.withConfigProvider(ConfigProvider.fromMap(new Map([["IN_PLAYWRIGHT", "true"]]))),
        Effect.provide(stubLayer(calls)),
      );

      expect(enabled).toBe(false);
      expect(calls).toStrictEqual([]);
    }),
  );
});

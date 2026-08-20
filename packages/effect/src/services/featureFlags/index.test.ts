import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect, Layer } from "effect";
import { FeatureFlagsService } from "#services/featureFlags/index";
import { PosthogTest, PosthogTestLayer } from "#testFixtures/posthog";
import { RedisTestLayer } from "#testFixtures/redis";

const ORG_ID = "org_feature_flags";

// RedisTestLayer installs a ConfigProvider holding only REDIS_URL, and that provider leaks into
// sibling layer construction, so APP_STAGE has to be pinned explicitly per layer rather than read
// from the ambient environment.
const testLayerForStage = (stage: string) =>
  FeatureFlagsService.DefaultWithoutDependencies.pipe(
    Layer.provide(
      Layer.setConfigProvider(
        ConfigProvider.fromMap(new Map([["APP_STAGE", stage]])).pipe(
          ConfigProvider.orElse(() => ConfigProvider.fromEnv()),
        ),
      ),
    ),
    Layer.provideMerge(Layer.mergeAll(RedisTestLayer, PosthogTestLayer)),
  );

const TestLayer = testLayerForStage("staging");
const LocalDevTestLayer = testLayerForStage("local-dev");

describe("FeatureFlagsService", () => {
  it.live("denies a flag PostHog does not report as enabled", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* posthog.setFeatureFlags({});

      const enabled = yield* FeatureFlagsService.isEnabled({
        flag: "agents",
        distinctId: "user_denies",
        orgId: ORG_ID,
      });

      expect(enabled).toBe(false);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.live("allows a flag PostHog reports as enabled", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* posthog.setFeatureFlags({ agents: true });

      const enabled = yield* FeatureFlagsService.isEnabled({
        flag: "agents",
        distinctId: "user_allows",
        orgId: ORG_ID,
      });

      expect(enabled).toBe(true);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.live("serves a repeat evaluation from the cache instead of asking PostHog again", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      const options = { flag: "agents", distinctId: "user_caches", orgId: ORG_ID } as const;

      yield* posthog.setFeatureFlags({ agents: true });
      expect(yield* FeatureFlagsService.isEnabled(options)).toBe(true);

      yield* posthog.setFeatureFlags({});

      expect(yield* FeatureFlagsService.isEnabled(options)).toBe(true);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.live("denies when PostHog evaluation fails", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* posthog.setFeatureFlags({ agents: true });
      yield* posthog.failFeatureFlags;

      const enabled = yield* FeatureFlagsService.isEnabled({
        flag: "agents",
        distinctId: "user_posthog_down",
        orgId: ORG_ID,
      });

      expect(enabled).toBe(false);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.live("does not cache a failed evaluation as a denial", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      const options = { flag: "agents", distinctId: "user_outage", orgId: ORG_ID } as const;

      yield* posthog.setFeatureFlags({ agents: true });
      yield* posthog.failFeatureFlags;
      expect(yield* FeatureFlagsService.isEnabled(options)).toBe(false);

      yield* posthog.resetFailures;

      expect(yield* FeatureFlagsService.isEnabled(options)).toBe(true);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.live("bypasses PostHog entirely in local dev, so no flag needs modelling", () =>
    Effect.gen(function* () {
      const enabled = yield* FeatureFlagsService.isEnabled({
        flag: "agents",
        distinctId: "user_local_dev",
        orgId: ORG_ID,
      });

      expect(enabled).toBe(true);
    }).pipe(Effect.provide(LocalDevTestLayer)),
  );
});

import { afterEach, describe, expect, it, vi } from "@effect/vitest";
import { PostHogMCP } from "@posthog/mcp";
import { ConfigProvider, Effect, Layer } from "effect";
import { McpAnalytics } from "#mcp/services/analytics";

const analyticsLayer = McpAnalytics.Default.pipe(
  Layer.provide(
    Layer.setConfigProvider(ConfigProvider.fromMap(new Map([["POSTHOG_API_TOKEN", "phc_test"]]))),
  ),
);

const withThrowingSdk = () => {
  vi.spyOn(PostHogMCP.prototype, "prepareToolCall").mockImplementation(() => {
    throw new Error("posthog exploded");
  });
  vi.spyOn(PostHogMCP.prototype, "shutdown").mockResolvedValue(undefined);
};

describe("McpAnalytics", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.effect("strips the context argument from the prepareToolCall fallback", () =>
    Effect.gen(function* () {
      withThrowingSdk();

      const analytics = yield* McpAnalytics;

      const prepared = yield* analytics.prepareToolCall("GetCircles", {
        context: "listing circles",
        query: "general",
      });

      expect(prepared).toEqual({ args: { query: "general" }, isMissingCapability: false });
    }).pipe(Effect.provide(analyticsLayer)),
  );

  it.effect("keeps absent arguments absent in the prepareToolCall fallback", () =>
    Effect.gen(function* () {
      withThrowingSdk();

      const analytics = yield* McpAnalytics;

      const prepared = yield* analytics.prepareToolCall("GetCircles");

      expect(prepared).toEqual({ args: undefined, isMissingCapability: false });
    }).pipe(Effect.provide(analyticsLayer)),
  );
});

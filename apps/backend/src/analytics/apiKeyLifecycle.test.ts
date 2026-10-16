import { describe, expect, it } from "@effect/vitest";
import { AnalyticsTestLayer, PosthogTest } from "@reintersect/effect/test";
import { Effect } from "effect";
import { recordApiKeyLifecycle } from "./apiKeyLifecycle";

describe("committed API key analytics", () => {
  it.effect("uses the accepted response ID and omits key material and request IDs", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      yield* recordApiKeyLifecycle({
        action: "created",
        requestedBy: "member",
        userId: "user-1",
        product: "desktop",
        response: { id: "committed-key", key: "secret-key-value" },
        body: { id: "untrusted-request-id", expiresIn: 86_400, metadata: { access: "readWrite" } },
      });
      const [event] = yield* posthog.getCapturedEvents;
      expect(event).toMatchObject({
        distinctId: "user-1",
        event: "api_key_created",
        properties: {
          api_key_id: "committed-key",
          product: "desktop",
          access: "readWrite",
          expires_in: "1d",
        },
      });
      expect(JSON.stringify(event)).not.toContain("secret-key-value");
      expect(JSON.stringify(event)).not.toContain("untrusted-request-id");
    }).pipe(Effect.provide(AnalyticsTestLayer)),
  );

  it.effect("captures committed revocation with the same key correlation", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      yield* recordApiKeyLifecycle({
        action: "revoked",
        requestedBy: "member",
        userId: "user-1",
        response: { id: "committed-key" },
      });
      expect(yield* posthog.getCapturedEvents).toMatchObject([
        { event: "api_key_revoked", properties: { api_key_id: "committed-key" } },
      ]);
    }).pipe(Effect.provide(AnalyticsTestLayer)),
  );

  it.effect("does not capture missing or invalid committed response IDs", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      yield* Effect.forEach(
        [undefined, null, {}, { id: "" }, { id: 12 }, { error: "rejected" }],
        (response) =>
          recordApiKeyLifecycle({
            action: "created",
            requestedBy: "member",
            userId: "user-1",
            response,
            body: { id: "request-key" },
          }),
      );
      expect(yield* posthog.getCaptureAttempts).toEqual([]);
    }).pipe(Effect.provide(AnalyticsTestLayer)),
  );

  it.effect("keeps invalid optional metadata out and contains capture failures", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      yield* posthog.failCaptures;
      yield* recordApiKeyLifecycle({
        action: "created",
        requestedBy: "member",
        userId: "user-1",
        response: { id: "key-1" },
        body: { metadata: { access: "private-diagnostic" }, expiresIn: null },
      });
      const [attempt] = yield* posthog.getCaptureAttempts;
      expect(attempt?.properties).toMatchObject({ api_key_id: "key-1" });
      expect(attempt?.properties).not.toHaveProperty("access");
      expect(yield* posthog.getCapturedEvents).toEqual([]);
    }).pipe(Effect.provide(AnalyticsTestLayer)),
  );

  it.effect("leaves keys the backend mints for the CLI to the CLI login outcome", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      yield* recordApiKeyLifecycle({
        action: "created",
        requestedBy: "backend",
        userId: "user-1",
        response: { id: "cli-key" },
        body: { expiresIn: 2_592_000, metadata: { access: "readWrite" } },
      });
      expect(yield* posthog.getCaptureAttempts).toEqual([]);
    }).pipe(Effect.provide(AnalyticsTestLayer)),
  );
});

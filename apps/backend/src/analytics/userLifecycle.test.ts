import { describe, expect, it } from "@effect/vitest";
import { AnalyticsTestLayer, PosthogTest } from "@reintersect/effect/test";
import { Effect } from "effect";
import { recordUserSignup } from "./userLifecycle";

const FLOW_ID = "ec27a745-6dc9-489b-bb5b-3baa07c9d11b";

describe("signup journey correlation", () => {
  it.effect("links signup to the client's onboarding attempt and product", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      yield* recordUserSignup({
        id: "user-1",
        email: "New@Example.COM ",
        onboardingFlowId: FLOW_ID,
        product: "pwa",
        signupMethod: "google",
      });
      expect(yield* posthog.getCapturedEvents).toMatchObject([
        {
          event: "user_signed_up",
          distinctId: "user-1",
          properties: {
            onboarding_flow_id: FLOW_ID,
            product: "pwa",
            email_domain: "example.com",
            signup_method: "google",
          },
        },
      ]);
    }).pipe(Effect.provide(AnalyticsTestLayer)),
  );

  it.effect("drops invalid flow headers and contains analytics delivery failure", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      yield* posthog.failCaptures;
      yield* recordUserSignup({ id: "user-1", onboardingFlowId: "private-untrusted-header" });
      const [attempt] = yield* posthog.getCaptureAttempts;
      expect(attempt?.properties).not.toHaveProperty("onboarding_flow_id");
      expect(JSON.stringify(attempt)).not.toContain("private-untrusted-header");
    }).pipe(Effect.provide(AnalyticsTestLayer)),
  );
});

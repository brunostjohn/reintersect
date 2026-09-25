import type { AnalyticsProduct } from "@reintersect/effect/product";
import type { SignInMethod } from "@reintersect/effect/services";
import { AnalyticsService } from "@reintersect/effect/services";
import { Clock, Effect, Option, Schema } from "effect";

interface RecordUserSignupOptions {
  id: string;
  email?: string;
  product?: AnalyticsProduct;
  onboardingFlowId?: unknown;
  signupMethod?: SignInMethod;
}

export const recordUserSignup = Effect.fn("analytics.recordUserSignup")(function* (
  user: RecordUserSignupOptions,
) {
  const analytics = yield* AnalyticsService;

  const now = yield* Clock.currentTimeMillis;
  yield* analytics
    .forSubject({ userId: user.id, product: user.product })
    .capture("user_signed_up", {
      signup_method: user.signupMethod ?? "email_otp",
      onboarding_flow_id: Schema.decodeUnknownOption(Schema.UUID)(user.onboardingFlowId).pipe(
        Option.getOrUndefined,
      ),
      email_domain: user.email?.split("@")[1]?.trim().toLowerCase() || "unknown",
      $set_once: { first_signed_up_at: new Date(now) },
    });
});

import type { Subscription as StripeSubscription } from "@better-auth/stripe";
import type { AnalyticsSubject, BackendAnalyticsEvent } from "@reintersect/effect/services";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { runAndIgnoreFailure } from "@reintersect/effect/utils";
import { captureException } from "@sentry/bun";
import { Cause, Duration, Effect, Option, Schema } from "effect";
import { ReintersectRuntime } from "#effects";

const runAnalytics = (effect: Effect.Effect<void, unknown, AnalyticsService | PrismaService>) =>
  runAndIgnoreFailure(
    effect,
    {
      label: "Failed to capture auth analytics",
      context: {},
      onFailure: (cause) => Effect.sync(() => captureException(Cause.squash(cause))),
    },
    ReintersectRuntime.runPromise,
  );

const capture = <E extends BackendAnalyticsEvent>(
  subject: AnalyticsSubject,
  event: E,
  properties: Parameters<ReturnType<AnalyticsService["forSubject"]>["capture"]>[1],
) =>
  runAnalytics(
    Effect.gen(function* () {
      const analytics = yield* AnalyticsService;
      yield* analytics.forSubject(subject).capture(event, properties as never);
    }),
  );

const emailDomain = (email: string | undefined) => email?.split("@")[1] ?? "unknown";

export const captureUserSignedUp = (user: { id: string; email?: string }) =>
  capture({ userId: user.id }, "user_signed_up", {
    signup_method: "email_otp",
    email_domain: emailDomain(user.email),
    $set_once: { first_signed_up_at: new Date() },
  });

export const captureUserLoggedIn = (options: { userId: string; orgId?: string }) =>
  capture({ orgId: options.orgId, userId: options.userId }, "user_logged_in", {});

const ApiKeyCreateShapeSchema = Schema.Struct({
  expiresIn: Schema.NullOr(Schema.Number),
  metadata: Schema.Struct({ access: Schema.String }),
});

const decodeApiKeyCreateShape = Schema.decodeUnknownOption(ApiKeyCreateShapeSchema);

const apiKeyExpiresIn = (expiresIn: number | null) =>
  expiresIn === null ? "never" : `${Duration.toDays(Duration.seconds(expiresIn))}d`;

export const captureApiKeyCreated = (options: { body: unknown; userId: string }) =>
  capture(
    { userId: options.userId },
    "api_key_created",
    Option.match(decodeApiKeyCreateShape(options.body), {
      onNone: () => ({}),
      onSome: (shape) => ({
        access: shape.metadata.access,
        expires_in: apiKeyExpiresIn(shape.expiresIn),
      }),
    }),
  );

export const captureApiKeyRevoked = (options: { userId: string }) =>
  capture({ userId: options.userId }, "api_key_revoked", {});

const captureForWorkspace = <E extends BackendAnalyticsEvent>(
  organizationId: string,
  event: E,
  properties: Parameters<ReturnType<AnalyticsService["forSubject"]>["capture"]>[1],
) =>
  runAnalytics(
    Effect.gen(function* () {
      const analytics = yield* AnalyticsService;
      const db = yield* PrismaService;

      const owner = yield* db.member
        .findFirst({
          where: { deactivated: false, organizationId, role: "owner" },
          orderBy: { createdAt: "asc" },
          select: { id: true, userId: true },
        })
        .pipe(Effect.map(Option.fromNullable));

      yield* Option.match(owner, {
        onNone: () => Effect.void,
        onSome: (member) =>
          analytics
            .forSubject({ memberId: member.id, orgId: organizationId, userId: member.userId })
            .capture(event, properties as never),
      });
    }),
  );

export const captureWorkspaceDeleted = (organizationId: string) =>
  captureForWorkspace(organizationId, "workspace_deleted", {
    workspace_id: organizationId,
    $insert_id: `workspace-deleted-${organizationId}`,
  });

const isConverted = (subscription: StripeSubscription) =>
  subscription.status === "active" && !!subscription.stripeSubscriptionId;

export const captureSubscriptionCreated = (subscription: StripeSubscription) => {
  const isTrial = subscription.status === "trialing";

  return captureForWorkspace(
    subscription.referenceId,
    isTrial ? "trial_started" : "subscription_created",
    {
      plan: subscription.plan,
      workspace_id: subscription.referenceId,
      billing_interval: subscription.billingInterval,
      seats: subscription.seats,
      $insert_id: `${isTrial ? "trial" : "subscription"}-created-${subscription.id}`,
      $set_once: { first_subscription_at: new Date() },
    },
  );
};

export const captureSubscriptionUpdated = (subscription: StripeSubscription) => {
  if (subscription.status === "canceled" || subscription.cancelAtPeriodEnd) {
    return captureForWorkspace(subscription.referenceId, "subscription_cancelled", {
      plan: subscription.plan,
      workspace_id: subscription.referenceId,
      cancel_at_period_end: !!subscription.cancelAtPeriodEnd,
      $insert_id: `subscription-cancelled-${subscription.id}-${subscription.status}`,
    });
  }

  if (isConverted(subscription)) {
    return captureForWorkspace(subscription.referenceId, "subscription_converted", {
      plan: subscription.plan,
      workspace_id: subscription.referenceId,
      billing_interval: subscription.billingInterval,
      seats: subscription.seats,
      $insert_id: `subscription-converted-${subscription.referenceId}`,
    });
  }

  return Promise.resolve();
};

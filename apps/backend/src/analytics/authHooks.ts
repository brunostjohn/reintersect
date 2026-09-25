import type { Subscription as StripeSubscription } from "@better-auth/stripe";
import type { AnalyticsProduct } from "@reintersect/effect/product";
import type {
  AnalyticsSubject,
  BackendAnalyticsEvent,
  SignInMethod,
} from "@reintersect/effect/services";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { runAndIgnoreFailure } from "@reintersect/effect/utils";
import { captureException } from "@sentry/bun";
import { Cause, Effect, Option } from "effect";
import { ReintersectRuntime } from "#effects";
import { recordApiKeyLifecycle } from "./apiKeyLifecycle";
import { recordUserSignup } from "./userLifecycle";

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

export const captureUserSignedUp = (user: Parameters<typeof recordUserSignup>[0]) =>
  runAnalytics(recordUserSignup(user));

export const captureUserLoggedIn = (options: {
  userId: string;
  orgId?: string;
  product?: AnalyticsProduct;
  loginMethod?: SignInMethod;
}) =>
  capture(
    { orgId: options.orgId, userId: options.userId, product: options.product },
    "user_logged_in",
    { login_method: options.loginMethod },
  );

export const captureApiKeyLifecycle = (options: Parameters<typeof recordApiKeyLifecycle>[0]) =>
  runAnalytics(recordApiKeyLifecycle(options));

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
    target_workspace_id: organizationId,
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
      target_workspace_id: subscription.referenceId,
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
      target_workspace_id: subscription.referenceId,
      cancel_at_period_end: !!subscription.cancelAtPeriodEnd,
      $insert_id: `subscription-cancelled-${subscription.id}-${subscription.status}`,
    });
  }

  if (isConverted(subscription)) {
    return captureForWorkspace(subscription.referenceId, "subscription_converted", {
      plan: subscription.plan,
      target_workspace_id: subscription.referenceId,
      billing_interval: subscription.billingInterval,
      seats: subscription.seats,
      $insert_id: `subscription-converted-${subscription.referenceId}`,
    });
  }

  return Promise.resolve();
};

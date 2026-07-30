import type { Subscription as StripeSubscription } from "@better-auth/stripe";
import type { Milestone } from "@reintersect/effect/schema";
import type { UserSource } from "@reintersect/effect/services";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { logAndIgnoreFailure, runAndIgnoreFailure } from "@reintersect/effect/utils";
import { captureException } from "@sentry/bun";
import { Cause, Duration, Effect } from "effect";
import { ReintersectRuntime } from "#effects";
import { AUTO_TRIAL_DAYS, TRIAL_ENDING_SOON_DAYS } from "#schema/index";

/**
 * Schedules a marketing job and swallows+logs+reports any scheduling failure,
 * then runs it on the shared runtime. For use from Better Auth hooks, which are
 * plain async functions outside any Effect context. Scheduling never blocks the
 * triggering request.
 */
const runMarketingSchedule = (
  effect: Effect.Effect<void, unknown, BackgroundJobs>,
  context: Record<string, unknown>,
) =>
  runAndIgnoreFailure(
    effect,
    {
      label: "Failed to schedule marketing job",
      context,
      onFailure: (cause) => Effect.sync(() => captureException(Cause.squash(cause))),
    },
    ReintersectRuntime.runPromise,
  );

const scheduleMarketingJob = (
  effect: Effect.Effect<void, unknown, BackgroundJobs>,
  label: string,
  context: Record<string, unknown>,
) =>
  effect.pipe(
    logAndIgnoreFailure({
      label,
      context,
    }),
  );

/**
 * Effect-returning: schedules the first-activation milestone job (idempotent per
 * user + milestone). For use inside server mutators / RPC handlers; compose with
 * `defer` in mutators. Logs and swallows scheduling errors.
 */
export const scheduleActivation = (milestone: Milestone, userId: string) =>
  scheduleMarketingJob(
    Effect.gen(function* () {
      const schedule = yield* BackgroundJobs;
      yield* schedule("record-user-activation-in-marketing", {
        payload: { userId, milestone },
        idempotencyKey: `activation-${milestone}-${userId}`,
      });
    }),
    "Failed to schedule activation marketing job",
    { userId, milestone },
  );

export const scheduleOnboardingMarketing = (userId: string, source: UserSource) =>
  scheduleMarketingJob(
    Effect.gen(function* () {
      const schedule = yield* BackgroundJobs;
      yield* schedule("onboard-user-in-marketing", {
        payload: { userId, source },
        idempotencyKey: userId,
      });
    }),
    "Failed to schedule user marketing onboarding",
    { userId, source },
  );

export const scheduleInviteAcceptedMarketing = (userId: string, organizationId: string) =>
  scheduleMarketingJob(
    Effect.gen(function* () {
      const schedule = yield* BackgroundJobs;
      yield* schedule("record-user-accepted-invite-in-marketing", {
        payload: { userId, organizationId },
        idempotencyKey: `${userId}-${organizationId}`,
      });
    }),
    "Failed to schedule invite marketing job",
    { userId, organizationId },
  );

/** Schedules the signup marketing job from the Better Auth user-create hook. */
export const scheduleSignupMarketing = (user: { id: string }) =>
  runMarketingSchedule(
    Effect.gen(function* () {
      const schedule = yield* BackgroundJobs;
      yield* schedule("record-user-signup-in-marketing", {
        payload: { userId: user.id },
        idempotencyKey: `signup-${user.id}`,
      });
    }),
    { userId: user.id },
  );

interface ScheduleWorkspaceCreatedOptions {
  user: { id: string };
  organization: { id: string; name: string };
  subscriptionId: string;
  trialEnd: Date;
}

/**
 * Schedules the workspace-creation marketing job plus the two delayed
 * trial-lifecycle jobs (ending-soon and ended). The trial jobs re-validate the
 * subscription at fire time, so converted / cancelled trials are skipped.
 */
export const scheduleWorkspaceCreatedJobs = ({
  user,
  organization,
  subscriptionId,
  trialEnd,
}: ScheduleWorkspaceCreatedOptions) =>
  runMarketingSchedule(
    Effect.gen(function* () {
      const schedule = yield* BackgroundJobs;

      yield* schedule("record-user-created-workspace-in-marketing", {
        payload: {
          userId: user.id,
          organizationId: organization.id,
          organizationName: organization.name,
          trialEndsAt: trialEnd.toISOString(),
        },
        idempotencyKey: `${user.id}-${organization.id}`,
      });

      yield* schedule("record-trial-status-in-marketing", {
        payload: { subscriptionId, userId: user.id, phase: "endingSoon" },
        idempotencyKey: `trial-endingSoon-${subscriptionId}`,
        delay: Duration.toMillis(Duration.days(AUTO_TRIAL_DAYS - TRIAL_ENDING_SOON_DAYS)),
      });

      yield* schedule("record-trial-status-in-marketing", {
        payload: { subscriptionId, userId: user.id, phase: "ended" },
        idempotencyKey: `trial-ended-${subscriptionId}`,
        delay: Duration.toMillis(Duration.days(AUTO_TRIAL_DAYS)),
      });
    }),
    { userId: user.id, organizationId: organization.id },
  );

/**
 * Reacts to a subscription create/update webhook: always schedules a paid-status
 * reconciliation (handles conversion, plan change, churn, resubscribe), and on a
 * real billable subscription also schedules the once-gated `userConverted`
 * signal.
 */
export const scheduleSubscriptionMarketing = (subscription: StripeSubscription) =>
  runMarketingSchedule(
    Effect.gen(function* () {
      const schedule = yield* BackgroundJobs;

      yield* schedule("sync-org-marketing-properties", {
        payload: { organizationId: subscription.referenceId },
      });

      if (subscription.status === "active" && subscription.stripeSubscriptionId) {
        yield* schedule("record-user-converted-in-marketing", {
          payload: { organizationId: subscription.referenceId, plan: subscription.plan },
          idempotencyKey: `converted-${subscription.referenceId}`,
        });
      }
    }),
    { organizationId: subscription.referenceId },
  );

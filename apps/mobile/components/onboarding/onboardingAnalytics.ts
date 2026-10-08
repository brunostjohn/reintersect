import type { OnboardingFlow, OnboardingStepSlug } from "@/components/onboarding/steps";
import { captureMobileEvent } from "@/lib/analytics";

export type OnboardingStepEventName =
  | "onboarding_step_viewed"
  | "onboarding_step_completed"
  | "onboarding_step_skipped"
  | "onboarding_finish_later_clicked";

export interface OnboardingStepEventOptions {
  readonly event: OnboardingStepEventName;
  readonly steps: readonly OnboardingStepSlug[];
  readonly step: OnboardingStepSlug;
  readonly flow: OnboardingFlow;
}

export const captureOnboardingStep = ({ event, steps, step, flow }: OnboardingStepEventOptions) =>
  captureMobileEvent(event, { flow, step, step_index: steps.indexOf(step) });

export interface OnboardingCompletedOptions {
  readonly flow: OnboardingFlow;
  readonly skippedSteps: number;
  readonly totalSteps: number;
}

export const captureOnboardingCompleted = ({
  flow,
  skippedSteps,
  totalSteps,
}: OnboardingCompletedOptions) =>
  captureMobileEvent("onboarding_completed", {
    flow,
    skipped_steps: skippedSteps,
    total_steps: totalSteps,
  });

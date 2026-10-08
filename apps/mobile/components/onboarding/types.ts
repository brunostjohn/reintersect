import type { OnboardingFlow, OnboardingStepSlug } from "@/components/onboarding/steps";

export interface SetupStepProps {
  steps: readonly OnboardingStepSlug[];
  flow: OnboardingFlow;
  onContinue: () => void;
  onSkip: () => void;
}

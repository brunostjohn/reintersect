import type { SetupStepProps } from "@/components/onboarding/types";
import { m } from "@reintersect/copy/messages";
import { CircleCheck } from "lucide-react-native";
import { ActivityIndicator } from "react-native";
import { Icon } from "@/components/native/Icon";
import { ListRow } from "@/components/native/ListRow";
import { OnboardingSection } from "@/components/onboarding/OnboardingSection";
import { OnboardingStepLayout } from "@/components/onboarding/OnboardingStepLayout";
import { useDomainStep } from "@/components/onboarding/useDomainStep";
import { haptics } from "@/lib/haptics";

const AvailabilityMark = ({ previewing, ready }: { previewing: boolean; ready: boolean }) => {
  if (previewing) return <ActivityIndicator />;
  if (!ready) return null;
  return <Icon icon={CircleCheck} size={20} tone="label" />;
};

export const DomainStep = ({ steps, onContinue, onSkip }: SetupStepProps) => {
  const step = useDomainStep();
  const ready = step.claimed || step.claimable;

  const primary = () => {
    if (step.claimed) {
      onContinue();
      return;
    }
    step.claim(() => {
      haptics.success();
      onContinue();
    });
  };

  return (
    <OnboardingStepLayout
      underNativeHeader
      testID="onboardingDomainStep"
      steps={steps}
      current="domain"
      title={m.onboarding_domain_title()}
      description={m.onboarding_domain_description({
        domain: step.domain,
        workspace: step.workspace,
      })}
      notice={step.failure}
      primary={{
        disabled: !ready,
        label: step.claimed ? m.common_actions_continue() : m.settings_workspace_domain_claim(),
        loading: step.claiming,
        onPress: primary,
        testID: "onboardingClaimDomain",
      }}
      onSkip={onSkip}
    >
      <OnboardingSection footer={step.stateLine ?? undefined}>
        <ListRow
          title={`@${step.domain}`}
          accessibilityHint={ready ? m.onboarding_domain_available() : undefined}
          trailing={<AvailabilityMark previewing={step.previewing} ready={ready} />}
        />
        {step.previewFailed ? (
          <ListRow
            title={m.common_actions_try_again()}
            subtitle={m.settings_workspace_domain_preview_failed()}
            onPress={step.retryPreview}
          />
        ) : null}
      </OnboardingSection>
    </OnboardingStepLayout>
  );
};

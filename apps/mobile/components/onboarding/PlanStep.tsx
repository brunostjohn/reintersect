import type { SetupStepProps } from "@/components/onboarding/types";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { useRouter } from "expo-router";
import { BrandLogo, MODEL_PROVIDER_BRANDS } from "@/components/brand/BrandLogo";
import { ListRow } from "@/components/native/ListRow";
import { OnboardingSection } from "@/components/onboarding/OnboardingSection";
import { OnboardingStepLayout } from "@/components/onboarding/OnboardingStepLayout";
import { PROVIDERS, providerName } from "@/components/settings/agents/providerAccounts";
import { useAgentNoun } from "@/hooks/useAgentNoun";

const LOGO_COLUMN = 20;

export const PlanStep = ({ steps, onContinue, onSkip }: SetupStepProps) => {
  const router = useRouter();
  const agentNoun = useAgentNoun();
  const [records] = useQuery(queries.ai.modelProviders({}));
  const connected = records.length > 0;

  return (
    <OnboardingStepLayout
      underNativeHeader
      testID="onboardingPlanStep"
      steps={steps}
      current="plan"
      title={m.onboarding_plan_title()}
      description={m.onboarding_plan_description({ nounTitlePlural: agentNoun.titlePlural })}
      primary={{ label: m.common_actions_continue(), onPress: onContinue }}
      onSkip={onSkip}
    >
      <OnboardingSection
        footer={
          connected
            ? undefined
            : m.onboarding_plan_later_hint({ nounTitlePlural: agentNoun.titlePlural })
        }
      >
        {PROVIDERS.map((provider) => (
          <ListRow
            key={provider}
            size="regular"
            title={providerName(provider)}
            subtitle={
              records.some((record) => record.provider === provider)
                ? m.common_status_connected()
                : undefined
            }
            leading={
              <BrandLogo name={MODEL_PROVIDER_BRANDS[provider]} size={18} tone="secondary" />
            }
            leadingWidth={LOGO_COLUMN}
            chevron
            onPress={() => router.push("/settings/agents/providers")}
          />
        ))}
      </OnboardingSection>
    </OnboardingStepLayout>
  );
};

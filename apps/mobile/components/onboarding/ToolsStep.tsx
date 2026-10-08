import type { IntegrationProviderValue } from "@reintersect/effect/schema";
import type { SetupStepProps } from "@/components/onboarding/types";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { integrationProviderLabel } from "@reintersect/effect/schema";
import { queries } from "@reintersect/zero";
import { useRouter } from "expo-router";
import { useFeatureFlagResult } from "posthog-react-native";
import { View } from "react-native";
import { AuthTextAction } from "@/components/auth/AuthTextAction";
import { BrandLogo, INTEGRATION_BRANDS } from "@/components/brand/BrandLogo";
import { OnboardingRow } from "@/components/onboarding/OnboardingRow";
import {
  OnboardingSection,
  OnboardingSectionHeader,
} from "@/components/onboarding/OnboardingSection";
import { OnboardingStepLayout } from "@/components/onboarding/OnboardingStepLayout";
import { SuggestedConnectors } from "@/components/onboarding/SuggestedConnectors";
import {
  providerDescription,
  providerParam,
} from "@/components/settings/integrations/integrationProviders";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { dev } from "@/lib/constants";
import { posthog } from "@/lib/posthog";

const BASE_INTEGRATIONS: readonly IntegrationProviderValue[] = ["Github", "Linear"];
const EXTRAS_INTEGRATIONS: readonly IntegrationProviderValue[] = ["Github", "Linear", "Granola"];

const OwnerIntegrations = () => {
  const router = useRouter();
  const [integrations] = useQuery(queries.integrations.workspaceIntegrations({}));
  const flag = useFeatureFlagResult("memoryExtras", posthog);
  const extras = dev || (flag?.variant ?? flag?.enabled) === true;
  const providers = extras ? EXTRAS_INTEGRATIONS : BASE_INTEGRATIONS;

  return (
    <OnboardingSection
      title={m.common_labels_integrations()}
      description={
        extras
          ? m.mobile_onboarding_tools_integrations_notes_subtitle()
          : m.mobile_onboarding_tools_integrations_subtitle()
      }
    >
      {providers.map((provider) => (
        <OnboardingRow
          key={provider}
          title={integrationProviderLabel(provider)}
          leading={<BrandLogo name={INTEGRATION_BRANDS[provider]} size={20} />}
          subtitle={
            integrations.some((row) => row.provider === provider && row.status === "Active")
              ? m.common_status_connected()
              : providerDescription(provider)
          }
          onPress={() =>
            router.push({
              params: { provider: providerParam(provider) },
              pathname: "/settings/integrations/[provider]",
            })
          }
        />
      ))}
    </OnboardingSection>
  );
};

export const ToolsStep = ({ steps, flow, onContinue, onSkip }: SetupStepProps) => {
  const router = useRouter();
  const agentNoun = useAgentNoun();
  const owner = flow === "owner";

  return (
    <OnboardingStepLayout
      underNativeHeader
      testID="onboardingToolsStep"
      steps={steps}
      current="tools"
      title={m.onboarding_tools_title()}
      description={
        owner
          ? m.onboarding_tools_owner_description({ nounTitlePlural: agentNoun.titlePlural })
          : m.onboarding_tools_member_description({ nounPlural: agentNoun.lowerPlural })
      }
      primary={{ label: m.common_actions_continue(), onPress: onContinue }}
      onSkip={onSkip}
    >
      {owner ? <OwnerIntegrations /> : null}
      <View className="gap-3">
        <OnboardingSectionHeader
          title={m.common_labels_connectors()}
          description={m.mobile_onboarding_tools_connectors_subtitle({
            nounPlural: agentNoun.lowerPlural,
          })}
        />
        <SuggestedConnectors flow={flow} />
        <AuthTextAction
          align="start"
          label={m.onboarding_tools_browse_connectors()}
          onPress={() =>
            router.push(
              owner
                ? "/settings/agents/workspace/connectors/add"
                : "/settings/agents/connectors/add",
            )
          }
        />
      </View>
    </OnboardingStepLayout>
  );
};

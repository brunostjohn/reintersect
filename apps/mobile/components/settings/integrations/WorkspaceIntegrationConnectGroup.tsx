import type { IntegrationProviderValue } from "@reintersect/effect/schema";
import type { useWorkspaceIntegrationConnect } from "@/components/settings/integrations/useWorkspaceIntegrationConnect";
import { m } from "@reintersect/copy/messages";
import { integrationProviderLabel } from "@reintersect/effect/schema";
import { Text } from "@reintersect/ui-react-native";
import { BrandLogo, INTEGRATION_BRANDS } from "@/components/brand/BrandLogo";
import { InsetGroup } from "@/components/native/InsetGroup";
import { GranolaKeyGroup } from "@/components/settings/integrations/GranolaKeyGroup";
import { providerConnectPrompt } from "@/components/settings/integrations/integrationProviders";
import { SettingsItem } from "@/components/settings/SettingsItem";

export interface WorkspaceIntegrationConnectGroupProps {
  provider: IntegrationProviderValue;
  connected: boolean;
  failure: string | null;
  flow: ReturnType<typeof useWorkspaceIntegrationConnect>;
}

const OAuthConnectGroup = ({
  provider,
  connected,
  flow,
}: Omit<WorkspaceIntegrationConnectGroupProps, "failure">) => (
  <InsetGroup
    footer={
      connected ? undefined : providerConnectPrompt(provider, integrationProviderLabel(provider))
    }
  >
    <SettingsItem
      testID={`workspaceIntegrationConnect-${provider}`}
      title={
        connected
          ? m.settings_agents_provider_reconnect_label({
              provider: integrationProviderLabel(provider),
            })
          : m.settings_agents_connect_title({ provider: integrationProviderLabel(provider) })
      }
      leading={<BrandLogo name={INTEGRATION_BRANDS[provider]} />}
      tone={flow.connecting ? "secondary" : "label"}
      separator={false}
      onPress={
        flow.connecting
          ? undefined
          : () => {
              void flow.connect(provider);
            }
      }
    />
  </InsetGroup>
);

export const WorkspaceIntegrationConnectGroup = ({
  provider,
  connected,
  failure,
  flow,
}: WorkspaceIntegrationConnectGroupProps) => (
  <>
    {provider === "Granola" && !connected ? (
      <GranolaKeyGroup
        value={flow.key}
        onChangeText={flow.setKey}
        verifying={flow.verifying}
        onVerify={flow.verifyKey}
      />
    ) : null}
    {provider === "Granola" ? null : (
      <OAuthConnectGroup provider={provider} connected={connected} flow={flow} />
    )}
    {failure ? <Text className="mx-4 mt-2 text-destructive text-sm">{failure}</Text> : null}
  </>
);

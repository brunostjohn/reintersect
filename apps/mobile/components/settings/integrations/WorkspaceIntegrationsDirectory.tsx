import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { integrationProviderLabel } from "@reintersect/effect/schema";
import { Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { useRouter } from "expo-router";
import { BrandLogo, INTEGRATION_BRANDS } from "@/components/brand/BrandLogo";
import { InsetGroup } from "@/components/native/InsetGroup";
import { GroupedMessage } from "@/components/settings/GroupedRows";
import {
  INTEGRATION_PROVIDERS,
  providerDescription,
  providerParam,
} from "@/components/settings/integrations/integrationProviders";
import { integrationDirectoryDetail } from "@/components/settings/integrations/integrationStatus";
import { useWorkspaceIntegrationConnect } from "@/components/settings/integrations/useWorkspaceIntegrationConnect";
import { SettingsButton } from "@/components/settings/SettingsButton";
import { SettingsItem } from "@/components/settings/SettingsItem";
import { SettingsScaffold } from "@/components/settings/SettingsScaffold";
import { useMe } from "@/hooks/useMe";

export const WorkspaceIntegrationsDirectory = ({ onRetry }: { onRetry: () => void }) => {
  const router = useRouter();
  const { isAdminOrOwner } = useMe();
  const [integrations, details] = useQuery(queries.integrations.workspaceIntegrations({}));
  const flow = useWorkspaceIntegrationConnect();

  if (!isAdminOrOwner) {
    return (
      <SettingsScaffold title={m.common_labels_integrations()}>
        <GroupedMessage>{m.settings_agents_unavailable()}</GroupedMessage>
      </SettingsScaffold>
    );
  }

  return (
    <SettingsScaffold testID="workspaceIntegrationsScreen" title={m.common_labels_integrations()}>
      <InsetGroup>
        {INTEGRATION_PROVIDERS.map((provider, index) => {
          const row = integrations.find((integration) => integration.provider === provider);
          const open = () => router.push(`/settings/integrations/${providerParam(provider)}`);
          return (
            <SettingsItem
              key={provider}
              testID={`workspaceIntegrationRow-${providerParam(provider)}`}
              title={integrationProviderLabel(provider)}
              subtitle={row ? integrationDirectoryDetail(row) : providerDescription(provider)}
              subtitleLines={0}
              trailing={
                row ? undefined : (
                  <SettingsButton
                    testID={`workspaceIntegrationConnect-${providerParam(provider)}`}
                    label={m.common_actions_connect()}
                    size="sm"
                    className="rounded-full"
                    disabled={flow.connecting}
                    onPress={() => {
                      if (provider === "Granola") open();
                      else void flow.connect(provider);
                    }}
                  />
                )
              }
              leading={<BrandLogo name={INTEGRATION_BRANDS[provider]} />}
              size="regular"
              chevron={row !== undefined}
              separator={index < INTEGRATION_PROVIDERS.length - 1}
              onPress={open}
            />
          );
        })}
      </InsetGroup>
      {flow.failure ? (
        <Text className="mx-4 mt-2 text-destructive text-sm">{flow.failure}</Text>
      ) : null}
      {details.type === "error" ? (
        <InsetGroup footer={m.common_feedback_check_connection_then_try_again()}>
          <SettingsItem
            title={m.common_actions_try_again()}
            tone="label"
            separator={false}
            onPress={onRetry}
          />
        </InsetGroup>
      ) : null}
    </SettingsScaffold>
  );
};

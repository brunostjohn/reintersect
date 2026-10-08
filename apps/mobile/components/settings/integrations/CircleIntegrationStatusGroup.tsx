import type { IntegrationProviderValue } from "@reintersect/effect/schema";
import { m } from "@reintersect/copy/messages";
import { integrationProviderLabel } from "@reintersect/effect/schema";
import { useRouter } from "expo-router";
import { InsetGroup } from "@/components/native/InsetGroup";
import {
  providerDescription,
  providerParam,
} from "@/components/settings/integrations/integrationProviders";
import { SettingsItem } from "@/components/settings/SettingsItem";

export interface CircleIntegrationStatusGroupProps {
  provider: IntegrationProviderValue;
  connected: boolean;
  lostAccess: boolean;
  isAdminOrOwner: boolean;
}

export const CircleIntegrationStatusGroup = ({
  provider,
  connected,
  lostAccess,
  isAdminOrOwner,
}: CircleIntegrationStatusGroupProps) => {
  const router = useRouter();

  if (connected && lostAccess) {
    return (
      <InsetGroup>
        <SettingsItem
          title={m.settings_circle_integration_lost_access()}
          tone="destructive"
          separator={false}
        />
      </InsetGroup>
    );
  }

  if (connected) return null;

  const providerLabel = integrationProviderLabel(provider);
  const connectFirst = [
    m.settings_circle_integration_connect_first_prefix({ provider: providerLabel }),
    m.common_labels_workspace_settings(),
    m.settings_circle_integration_connect_first_suffix(),
  ].join(" ");

  return (
    <InsetGroup footer={`${providerDescription(provider)} ${connectFirst}`}>
      <SettingsItem
        title={m.settings_circle_integration_not_connected()}
        tone="secondary"
        separator={isAdminOrOwner}
      />
      {isAdminOrOwner ? (
        <SettingsItem
          title={m.common_labels_workspace_settings()}
          tone="label"
          chevron
          separator={false}
          onPress={() => router.push(`/settings/integrations/${providerParam(provider)}`)}
        />
      ) : null}
    </InsetGroup>
  );
};

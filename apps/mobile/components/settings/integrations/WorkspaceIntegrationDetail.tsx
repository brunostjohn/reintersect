import type { IntegrationProviderValue } from "@reintersect/effect/schema";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { integrationProviderLabel } from "@reintersect/effect/schema";
import { queries } from "@reintersect/zero";
import { useLocalSearchParams } from "expo-router";
import { InsetGroup } from "@/components/native/InsetGroup";
import { GroupedMessage } from "@/components/settings/GroupedRows";
import { useWorkspaceIntegrationConnect } from "@/components/settings/integrations/useWorkspaceIntegrationConnect";
import { WorkspaceIntegrationConnectedGroups } from "@/components/settings/integrations/WorkspaceIntegrationConnectedGroups";
import { WorkspaceIntegrationConnectGroup } from "@/components/settings/integrations/WorkspaceIntegrationConnectGroup";
import { SettingsItem } from "@/components/settings/SettingsItem";
import { SettingsScaffold } from "@/components/settings/SettingsScaffold";
import { useMe } from "@/hooks/useMe";

export interface WorkspaceIntegrationDetailProps {
  provider: IntegrationProviderValue;
  onRetry: () => void;
}

export const WorkspaceIntegrationDetail = ({
  provider,
  onRetry,
}: WorkspaceIntegrationDetailProps) => {
  const { reason } = useLocalSearchParams<{ reason?: string }>();
  const { isAdminOrOwner } = useMe();
  const [integrations, integrationDetails] = useQuery(
    queries.integrations.workspaceIntegrations({}),
  );
  const [subscription] = useQuery(queries.orgs.subscriptions());
  const paid = subscription?.status === "active" || subscription?.status === "past_due";
  const flow = useWorkspaceIntegrationConnect();
  const connected = integrations.some(
    (item) => item.provider === provider && item.status === "Active",
  );
  const providerLabel = integrationProviderLabel(provider);
  const ready = integrations.length > 0 || integrationDetails.type === "complete";
  const reasonFailure = reason
    ? m.settings_workspace_integrations_connect_failed({ providerLabel })
    : null;

  if (!isAdminOrOwner) {
    return (
      <SettingsScaffold title={providerLabel}>
        <GroupedMessage>{m.settings_agents_unavailable()}</GroupedMessage>
      </SettingsScaffold>
    );
  }

  return (
    <SettingsScaffold testID={`workspaceIntegration-${provider}`} title={providerLabel}>
      {integrationDetails.type === "error" ? (
        <InsetGroup footer={m.common_feedback_check_connection_then_try_again()}>
          <SettingsItem
            title={m.common_actions_try_again()}
            tone="label"
            separator={false}
            onPress={onRetry}
          />
        </InsetGroup>
      ) : null}
      {ready ? (
        <WorkspaceIntegrationConnectGroup
          provider={provider}
          connected={connected}
          failure={flow.failure ?? reasonFailure}
          flow={flow}
        />
      ) : null}
      {ready && connected ? (
        <WorkspaceIntegrationConnectedGroups provider={provider} paid={paid} flow={flow} />
      ) : null}
    </SettingsScaffold>
  );
};

import { m } from "@reintersect/copy/messages";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { GroupedMessage } from "@/components/settings/GroupedRows";
import { providerFromParam } from "@/components/settings/integrations/integrationProviders";
import { WorkspaceIntegrationDetail } from "@/components/settings/integrations/WorkspaceIntegrationDetail";
import { SettingsScaffold } from "@/components/settings/SettingsScaffold";

export default function WorkspaceIntegrationScreen() {
  const { provider: param } = useLocalSearchParams<{ provider: string }>();
  const provider = providerFromParam(param);
  const [retry, setRetry] = useState(0);

  if (!provider) {
    return (
      <SettingsScaffold title={m.common_labels_integrations()}>
        <GroupedMessage>{m.settings_agents_unavailable()}</GroupedMessage>
      </SettingsScaffold>
    );
  }

  return (
    <WorkspaceIntegrationDetail
      key={retry}
      provider={provider}
      onRetry={() => setRetry((current) => current + 1)}
    />
  );
}

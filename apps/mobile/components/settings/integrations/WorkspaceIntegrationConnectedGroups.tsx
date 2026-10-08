import type { IntegrationProviderValue } from "@reintersect/effect/schema";
import type { useWorkspaceIntegrationConnect } from "@/components/settings/integrations/useWorkspaceIntegrationConnect";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { integrationProviderLabel } from "@reintersect/effect/schema";
import { mutators } from "@reintersect/zero";
import { InsetGroup } from "@/components/native/InsetGroup";
import { granolaOutcomeLine } from "@/components/settings/integrations/useWorkspaceIntegrationConnect";
import { WorkspaceIntegrationResourcesGroup } from "@/components/settings/integrations/WorkspaceIntegrationResourcesGroup";
import { SettingsItem } from "@/components/settings/SettingsItem";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { confirmDestructive } from "@/lib/confirm";
import { runMutation } from "@/lib/runMutation";

export interface WorkspaceIntegrationConnectedGroupsProps {
  provider: IntegrationProviderValue;
  paid: boolean;
  flow: ReturnType<typeof useWorkspaceIntegrationConnect>;
}

const GranolaSyncGroup = ({ flow }: Pick<WorkspaceIntegrationConnectedGroupsProps, "flow">) => (
  <InsetGroup
    footer={
      flow.syncOutcome
        ? granolaOutcomeLine(flow.syncOutcome)
        : m.settings_workspace_granola_sync_explainer()
    }
  >
    <SettingsItem
      title={
        flow.turningOnSync
          ? m.settings_workspace_granola_turning_on()
          : m.settings_workspace_granola_sync_title()
      }
      tone={flow.turningOnSync ? "secondary" : "label"}
      separator={false}
      onPress={flow.turningOnSync ? undefined : flow.turnOnSync}
    />
  </InsetGroup>
);

export const WorkspaceIntegrationConnectedGroups = ({
  provider,
  paid,
  flow,
}: WorkspaceIntegrationConnectedGroupsProps) => {
  const z = useZero();
  const agentNoun = useAgentNoun();
  const providerLabel = integrationProviderLabel(provider);

  const disconnect = () =>
    confirmDestructive({
      title: m.settings_workspace_integrations_disconnect_title({ providerLabel }),
      message: m.settings_workspace_integrations_disconnect_description({
        nounTitlePlural: agentNoun.titlePlural,
        providerLabel,
      }),
      confirmLabel: m.settings_workspace_integrations_disconnect_provider({ providerLabel }),
      onConfirm: () =>
        runMutation(z.mutate(mutators.workspaceIntegrations.disconnect({ provider }))),
    });

  return (
    <>
      <WorkspaceIntegrationResourcesGroup provider={provider} paid={paid} />
      {provider === "Granola" ? <GranolaSyncGroup flow={flow} /> : null}
      <InsetGroup
        header={m.settings_workspace_integrations_disconnect_section_title()}
        footer={m.settings_workspace_integrations_disconnect_section_description()}
      >
        <SettingsItem
          title={m.settings_workspace_integrations_disconnect_provider({ providerLabel })}
          tone="destructive"
          separator={false}
          onPress={disconnect}
        />
      </InsetGroup>
    </>
  );
};

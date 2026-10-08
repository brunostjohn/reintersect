import type { SettingsLink } from "@/components/settings/SettingsLinkGroup";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { CIRCLE_AGENT_FLAG } from "@reintersect/effect/schema";
import { mutators } from "@reintersect/zero";
import { type Href, useRouter } from "expo-router";
import { Brain, FolderGit2, Variable, Workflow } from "lucide-react-native";
import { useFeatureFlagResult } from "posthog-react-native";
import { AgentSettingsUnavailable } from "@/components/settings/agents/AgentSettingsUnavailable";
import { CircleAgentModelSetting } from "@/components/settings/agents/CircleAgentModelSetting";
import { LimitScheduleSetting } from "@/components/settings/agents/LimitScheduleSetting";
import { ProvidersSection } from "@/components/settings/agents/ProvidersSection";
import { WorkspaceAgentChatSharing } from "@/components/settings/agents/WorkspaceAgentChatSharing";
import { WorkspaceCircleAgentModels } from "@/components/settings/agents/WorkspaceCircleAgentModels";
import { GroupedSwitchRow } from "@/components/settings/GroupedRows";
import { SettingsLinkGroup } from "@/components/settings/SettingsLinkGroup";
import {
  SettingsCard,
  SettingsFooter,
  SettingsScaffold,
  SettingsSectionLabel,
} from "@/components/settings/SettingsScaffold";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { useMe } from "@/hooks/useMe";
import { dev } from "@/lib/constants";
import { posthog } from "@/lib/posthog";
import { runMutation } from "@/lib/runMutation";

interface AgentOverviewProps {
  workspace?: boolean;
}

interface AgentSettingsLinksOptions {
  workspace: boolean;
  nounPlural: string;
  open: (path: Href) => void;
}

const agentSettingsLinks = ({ workspace, nounPlural, open }: AgentSettingsLinksOptions) => {
  const base = workspace ? "/settings/agents/workspace" : "/settings/agents";
  const connectors: SettingsLink = {
    description: workspace
      ? m.settings_agents_workspace_overview_connectors_description({ nounPlural })
      : m.settings_agents_overview_connectors_description({ nounPlural }),
    icon: Workflow,
    id: "connectors",
    label: m.common_labels_connectors(),
    onPress: () => open(`${base}/connectors`),
    testID: "agentConnectorsRow",
  };
  const memory: SettingsLink = {
    description: workspace
      ? m.settings_agents_workspace_overview_memory_description({ nounPlural })
      : m.settings_agents_overview_memory_description(),
    icon: Brain,
    id: "memory",
    label: m.common_labels_memory(),
    onPress: () => open(`${base}/memory`),
    testID: "agentMemoryRow",
  };
  const envVars: SettingsLink = {
    description: workspace
      ? m.settings_agents_workspace_overview_env_vars_description({ nounPlural })
      : m.settings_agents_overview_env_vars_description({ nounPlural }),
    icon: Variable,
    id: "env-vars",
    label: m.common_labels_environment_variables(),
    onPress: () => open(`${base}/env-vars`),
    testID: "agentVariablesRow",
  };
  const repositories: SettingsLink = {
    description: m.settings_agents_workspace_overview_repositories_description({ nounPlural }),
    icon: FolderGit2,
    id: "repositories",
    label: m.common_labels_repositories(),
    onPress: () => open("/settings/agents/workspace/repositories"),
    testID: "agentRepositoriesRow",
  };
  return workspace ? [connectors, memory, repositories, envVars] : [connectors, envVars, memory];
};

export const AgentOverview = ({ workspace = false }: AgentOverviewProps) => {
  const router = useRouter();
  const z = useZero();
  const { me, isAdminOrOwner } = useMe();
  const agentNoun = useAgentNoun();
  const circleAgentFlag = useFeatureFlagResult(CIRCLE_AGENT_FLAG, posthog);
  const circleAgentEnabled = dev || (circleAgentFlag?.variant ?? circleAgentFlag?.enabled) === true;
  const nounPlural = agentNoun.lowerPlural;

  if (workspace && !isAdminOrOwner) {
    return <AgentSettingsUnavailable title={agentNoun.titlePlural} />;
  }

  const links = agentSettingsLinks({
    nounPlural,
    open: (path) => router.push(path),
    workspace,
  });

  return (
    <SettingsScaffold
      testID={workspace ? "workspaceAgentSettingsScreen" : "personalAgentSettingsScreen"}
      title={
        workspace
          ? m.mobile_settings_workspace_agents_title({ nounLowerPlural: nounPlural })
          : agentNoun.titlePlural
      }
    >
      {workspace ? null : (
        <>
          <SettingsSectionLabel>{m.settings_agents_providers_heading()}</SettingsSectionLabel>
          <ProvidersSection />
        </>
      )}

      <SettingsLinkGroup links={links} />

      {!workspace && me?.agentInitiationsEnabled !== undefined ? (
        <>
          <SettingsSectionLabel>{m.settings_agents_initiations_heading()}</SettingsSectionLabel>
          <SettingsCard>
            <GroupedSwitchRow
              testID="agentInitiationsSwitch"
              label={m.settings_agents_initiations_label({ nounPlural })}
              value={me.agentInitiationsEnabled}
              onValueChange={(enabled) =>
                runMutation(z.mutate(mutators.member.setAgentInitiationsEnabled({ enabled })))
              }
            />
          </SettingsCard>
          <SettingsFooter>{m.settings_agents_initiations_description()}</SettingsFooter>
        </>
      ) : null}

      {workspace ? <WorkspaceAgentChatSharing /> : null}
      {circleAgentEnabled && workspace ? <WorkspaceCircleAgentModels /> : null}
      {circleAgentEnabled && !workspace ? <CircleAgentModelSetting /> : null}
      {workspace ? null : <LimitScheduleSetting />}
    </SettingsScaffold>
  );
};

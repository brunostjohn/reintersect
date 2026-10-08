import type { CircleAgentModelChoice } from "@/components/settings/agents/circleAgentModels";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { mutators, queries } from "@reintersect/zero";
import { useRouter } from "expo-router";
import { useState } from "react";
import { CircleAgentModelPicker } from "@/components/settings/agents/CircleAgentModelPicker";
import {
  choiceModel,
  resolveWorkspaceDefault,
  settleSettingMutation,
} from "@/components/settings/agents/circleAgentModels";
import { GroupedCheckRow } from "@/components/settings/GroupedRows";
import { SettingsMessageRow } from "@/components/settings/SettingsControls";
import {
  SettingsCard,
  SettingsFooter,
  SettingsRowDivider,
  SettingsSectionLabel,
} from "@/components/settings/SettingsScaffold";
import { useAgentModels } from "@/lib/agents/model";

export const CircleAgentModelSetting = () => {
  const z = useZero();
  const router = useRouter();
  const modelsQuery = useAgentModels();
  const [override, overrideDetails] = useQuery(queries.people.myCircleAgentModel());
  const [workspace, workspaceDetails] = useQuery(queries.orgs.circleAgentModels());
  const [pickingModel, setPickingModel] = useState(false);
  const models = modelsQuery.data?.models ?? [];
  const specific = override !== undefined || pickingModel;
  const failed =
    modelsQuery.isError || overrideDetails.type === "error" || workspaceDetails.type === "error";
  const loading =
    modelsQuery.isPending ||
    (override === undefined && overrideDetails.type === "unknown") ||
    (workspace === undefined && workspaceDetails.type === "unknown");

  const workspaceDefault = resolveWorkspaceDefault({
    models,
    workspaceModels: workspace?.circleAgentModels ?? [],
    preferredProvider: workspace?.circleAgentProvider ?? null,
  });

  const choose = (choice: CircleAgentModelChoice) =>
    settleSettingMutation(z.mutate(mutators.member.setCircleAgentModel(choice)));

  const chooseDefault = () => {
    setPickingModel(false);
    if (override !== undefined)
      settleSettingMutation(z.mutate(mutators.member.clearCircleAgentModel({})));
  };

  const renderBody = () => {
    if (failed) {
      return (
        <SettingsMessageRow
          tone="destructive"
          title={m.settings_agents_circle_agent_model_load_failed()}
          actionLabel={m.common_actions_try_again()}
          onAction={() => void modelsQuery.refetch()}
        />
      );
    }
    if (models.length === 0) {
      return (
        <SettingsMessageRow
          title={m.agents_no_provider_heading_none()}
          description={m.settings_agents_circle_agent_model_no_provider_description()}
          actionLabel={m.agents_no_provider_connect_action()}
          onAction={() => router.push("/settings/agents/providers")}
        />
      );
    }
    return (
      <>
        <GroupedCheckRow
          testID="circleAgentModelDefault"
          title={m.settings_agents_circle_agent_model_default_title()}
          subtitle={
            workspaceDefault === undefined
              ? m.settings_agents_circle_agent_model_default_automatic()
              : m.settings_agents_circle_agent_model_default_current({
                  model: workspaceDefault.displayName,
                })
          }
          selected={!specific}
          onPress={chooseDefault}
        />
        <SettingsRowDivider inset="none" />
        <GroupedCheckRow
          testID="circleAgentModelSpecific"
          title={m.settings_agents_circle_agent_model_specific_title()}
          subtitle={
            override !== undefined && choiceModel(models, override) === undefined
              ? m.settings_agents_circle_agent_model_specific_unavailable()
              : m.settings_agents_circle_agent_model_specific_description()
          }
          selected={specific}
          onPress={() => setPickingModel(true)}
        />
        {specific ? (
          <CircleAgentModelPicker models={models} choice={override} onChange={choose} />
        ) : null}
      </>
    );
  };

  if (loading && !failed) return null;

  return (
    <>
      <SettingsSectionLabel>{m.settings_agents_circle_agent_model_heading()}</SettingsSectionLabel>
      <SettingsCard>{renderBody()}</SettingsCard>
      <SettingsFooter>{m.settings_agents_circle_agent_model_description()}</SettingsFooter>
    </>
  );
};

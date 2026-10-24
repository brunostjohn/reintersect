import type { ModelProvider } from "@reintersect/database";
import type { ModelDetails } from "@reintersect/effect/schema";
import type { CircleAgentModelChoice } from "@/components/settings/agents/circleAgentModels";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { mutators, queries } from "@reintersect/zero";
import { useRouter } from "expo-router";
import { Fragment } from "react";
import { View } from "react-native";
import { BrandLogo, MODEL_PROVIDER_BRANDS } from "@/components/brand/BrandLogo";
import { CircleAgentModelPicker } from "@/components/settings/agents/CircleAgentModelPicker";
import { settleSettingMutation } from "@/components/settings/agents/circleAgentModels";
import { PROVIDERS, providerName } from "@/components/settings/agents/providerAccounts";
import { WorkspaceModelPool } from "@/components/settings/agents/WorkspaceModelPool";
import {
  SettingsActionRow,
  SettingsMessageRow,
  SettingsValueRow,
} from "@/components/settings/SettingsControls";
import { SettingsItem } from "@/components/settings/SettingsItem";
import {
  SettingsCard,
  SettingsFooter,
  SettingsRowDivider,
  SettingsSectionLabel,
} from "@/components/settings/SettingsScaffold";
import { useAgentModels } from "@/lib/agents/model";

const NO_PREFERENCE = "none";

interface ProviderDescriptionOptions {
  provider: ModelProvider;
  connected: boolean;
  needsReconnect: boolean;
  stored: CircleAgentModelChoice | undefined;
}

const providerDescription = ({
  provider,
  connected,
  needsReconnect,
  stored,
}: ProviderDescriptionOptions) => {
  const name = providerName(provider);
  if (connected && stored !== undefined) {
    return m.settings_agents_circle_agent_model_workspace_provider_set({ provider: name });
  }
  if (connected) return m.settings_agents_circle_agent_model_workspace_provider_unset();
  if (stored !== undefined) {
    return m.settings_agents_circle_agent_model_workspace_provider_stored({
      model: stored.modelId,
      provider: name,
    });
  }
  if (needsReconnect) return m.mobile_settings_agents_model_reconnect_footer({ provider: name });
  return m.settings_agents_circle_agent_model_workspace_provider_connect({ provider: name });
};

const CircleAgentModels = () => {
  const z = useZero();
  const router = useRouter();
  const modelsQuery = useAgentModels();
  const [workspace, details] = useQuery(queries.orgs.circleAgentModels());
  const [accounts] = useQuery(queries.ai.modelProviders({}));
  const models: readonly ModelDetails[] = modelsQuery.data?.models ?? [];
  const rows = workspace?.circleAgentModels ?? [];

  if (modelsQuery.isError || details.type === "error") {
    return (
      <>
        <SettingsSectionLabel>
          {m.settings_agents_circle_agent_model_heading()}
        </SettingsSectionLabel>
        <SettingsCard>
          <SettingsMessageRow
            tone="destructive"
            title={m.settings_agents_circle_agent_model_load_failed()}
            actionLabel={m.common_actions_try_again()}
            onAction={() => void modelsQuery.refetch()}
          />
        </SettingsCard>
      </>
    );
  }

  if (modelsQuery.isPending || (workspace === undefined && details.type === "unknown")) return null;

  return (
    <>
      <SettingsSectionLabel>{m.settings_agents_circle_agent_model_heading()}</SettingsSectionLabel>
      {PROVIDERS.map((provider, index) => {
        const name = providerName(provider);
        const providerModels = models.filter((model) => model.provider === provider);
        const stored = rows.find((row) => row.provider === provider);
        const connected = providerModels.length > 0;
        const needsReconnect = accounts.some((account) => account.provider === provider);
        return (
          <Fragment key={provider}>
            {index > 0 ? <View className="h-8" /> : null}
            <SettingsCard>
              <SettingsItem
                size="regular"
                title={name}
                leading={<BrandLogo name={MODEL_PROVIDER_BRANDS[provider]} />}
                leadingWidth={30}
                separator={false}
              />
              {connected ? (
                <CircleAgentModelPicker
                  models={providerModels}
                  choice={stored}
                  onChange={(choice) =>
                    settleSettingMutation(z.mutate(mutators.org.setCircleAgentModel(choice)))
                  }
                />
              ) : (
                <>
                  <SettingsRowDivider inset="none" />
                  <SettingsActionRow
                    label={
                      needsReconnect
                        ? m.settings_agents_provider_reconnect_label({ provider: name })
                        : m.settings_agents_connect_title({ provider: name })
                    }
                    onPress={() => router.push("/settings/agents/providers")}
                  />
                </>
              )}
              {stored === undefined ? null : (
                <>
                  <SettingsRowDivider inset="none" />
                  <SettingsActionRow
                    tone="destructive"
                    label={m.settings_agents_circle_agent_model_workspace_clear_label({
                      provider: name,
                    })}
                    onPress={() =>
                      settleSettingMutation(
                        z.mutate(mutators.org.clearCircleAgentModel({ provider })),
                      )
                    }
                  />
                </>
              )}
            </SettingsCard>
            <SettingsFooter>
              {providerDescription({ connected, needsReconnect, provider, stored })}
            </SettingsFooter>
          </Fragment>
        );
      })}
      <View className="h-8" />
      <SettingsCard>
        <SettingsValueRow<ModelProvider | typeof NO_PREFERENCE>
          label={m.settings_agents_circle_agent_model_workspace_both_title()}
          value={workspace?.circleAgentProvider ?? NO_PREFERENCE}
          options={[
            ...PROVIDERS.map((provider) => ({ value: provider, label: providerName(provider) })),
            {
              value: NO_PREFERENCE,
              label: m.settings_agents_circle_agent_model_workspace_both_none(),
            },
          ]}
          onChange={(value) =>
            settleSettingMutation(
              z.mutate(
                mutators.org.setCircleAgentProvider({
                  provider: value === NO_PREFERENCE ? null : value,
                }),
              ),
            )
          }
        />
      </SettingsCard>
      <SettingsFooter>
        {m.settings_agents_circle_agent_model_workspace_both_description()}
      </SettingsFooter>
      <SettingsFooter>
        {m.settings_agents_circle_agent_model_workspace_description()}
      </SettingsFooter>
    </>
  );
};

export const WorkspaceCircleAgentModels = () => (
  <>
    <WorkspaceModelPool />
    <CircleAgentModels />
  </>
);

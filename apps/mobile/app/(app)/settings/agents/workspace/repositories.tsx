import { m } from "@reintersect/copy/messages";
import { useQuery as useZeroQuery } from "@reintersect/database/zero/react";
import { integrationProviderLabel } from "@reintersect/effect/schema";
import { queries } from "@reintersect/zero";
import { useQuery } from "@tanstack/react-query";
import { Effect } from "effect";
import { useRouter } from "expo-router";
import { View } from "react-native";
import { AgentFeatureGate } from "@/components/agents/AgentFeatureGate";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { AgentSettingsUnavailable } from "@/components/settings/agents/AgentSettingsUnavailable";
import { SettingsMessageRow } from "@/components/settings/SettingsControls";
import { SettingsItem } from "@/components/settings/SettingsItem";
import {
  SettingsCard,
  SettingsRowDivider,
  SettingsScaffold,
} from "@/components/settings/SettingsScaffold";
import { useMe } from "@/hooks/useMe";
import { eq } from "@/lib/effect/client";
import { AgentsRPCClient } from "@/lib/effect/rpc";

const readRepositories = Effect.fnUntraced(function* () {
  const client = yield* AgentsRPCClient;
  return yield* client.ListCodingRepositories();
});

const RepositoriesContent = () => {
  const router = useRouter();
  const { isAdminOrOwner } = useMe();
  const repositories = useQuery(
    eq.queryOptions({
      queryKey: ["agents", "coding-repositories"],
      queryFn: readRepositories,
      enabled: isAdminOrOwner,
    }),
  );
  const [workspaceLinks] = useZeroQuery(queries.integrations.workspaceLinks({}));
  const [circleLinks] = useZeroQuery(
    queries.integrations.providerCircleLinks({ provider: "Github" }),
  );
  const sharedIds = new Set(
    (workspaceLinks ?? [])
      .filter((link) => link.provider === "Github")
      .map((link) => link.externalId),
  );

  if (!isAdminOrOwner) {
    return <AgentSettingsUnavailable title={m.common_labels_repositories()} />;
  }

  const rows = repositories.data?.repositories ?? [];
  const linkedLabel = (repositoryId: string) => {
    if (sharedIds.has(repositoryId)) return m.common_labels_linked_for_everyone();
    const circles = (circleLinks ?? []).flatMap((link) =>
      link.externalId === repositoryId && link.team ? [link.team.name] : [],
    );
    return circles.length > 0
      ? m.settings_agents_repositories_linked_in({ circles: circles.join(", ") })
      : m.common_labels_not_linked();
  };

  return (
    <SettingsScaffold
      testID="workspaceAgentRepositoriesScreen"
      title={m.common_labels_repositories()}
    >
      <View className="h-6" />
      <SettingsCard>
        {repositories.isError ? (
          <SettingsMessageRow
            tone="destructive"
            title={m.settings_agents_repositories_load_failed()}
            actionLabel={m.common_actions_try_again()}
            onAction={() => void repositories.refetch()}
          />
        ) : null}
        {repositories.isSuccess && rows.length === 0 ? (
          <>
            <SettingsMessageRow tone="secondary" title={m.settings_agents_repositories_empty()} />
            <SettingsRowDivider />
            <SettingsItem
              testID="repositoriesConnectGithubRow"
              size="regular"
              title={m.settings_agents_connect_title({
                provider: integrationProviderLabel("Github"),
              })}
              leading={<BrandLogo name="github" />}
              chevron
              separator={false}
              onPress={() => router.push("/settings/integrations/github")}
            />
          </>
        ) : null}
        {rows.map((repository, index) => (
          <SettingsItem
            key={repository.repositoryId}
            size="regular"
            title={repository.fullName}
            subtitle={linkedLabel(repository.repositoryId)}
            leading={<BrandLogo name="github" />}
            accessibilityLabel={m.settings_agents_repositories_manage_label({
              repository: repository.fullName,
            })}
            separator={index < rows.length - 1}
            chevron
            onPress={() => router.push("/settings/integrations/github")}
          />
        ))}
      </SettingsCard>
    </SettingsScaffold>
  );
};

export default function WorkspaceAgentRepositoriesScreen() {
  return (
    <AgentFeatureGate returnTo="/settings">
      <RepositoriesContent />
    </AgentFeatureGate>
  );
}

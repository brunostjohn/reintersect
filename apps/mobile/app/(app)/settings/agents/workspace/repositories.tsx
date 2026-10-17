import { m } from "@reintersect/copy/messages";
import { useQuery as useZeroQuery } from "@reintersect/database/zero/react";
import { integrationProviderLabel } from "@reintersect/effect/schema";
import { queries } from "@reintersect/zero";
import { useQuery } from "@tanstack/react-query";
import { Effect } from "effect";
import { Stack, useRouter } from "expo-router";
import { View } from "react-native";
import { AgentFeatureGate } from "@/components/agents/AgentFeatureGate";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { AgentSettingsUnavailable } from "@/components/settings/agents/AgentSettingsUnavailable";
import { SettingsVirtualList } from "@/components/settings/members/SettingsVirtualList";
import { SettingsMessageRow } from "@/components/settings/SettingsControls";
import { SettingsItem } from "@/components/settings/SettingsItem";
import { useMe } from "@/hooks/useMe";
import { useScrollEdgeTitle } from "@/hooks/useScrollEdgeTitle";
import { eq } from "@/lib/effect/client";
import { AgentsRPCClient } from "@/lib/effect/rpc";

type RepositoryItem<R> =
  | { readonly kind: "error"; readonly key: string }
  | { readonly kind: "empty"; readonly key: string }
  | { readonly kind: "connect"; readonly key: string }
  | { readonly kind: "repository"; readonly key: string; readonly repository: R };

const readRepositories = Effect.fnUntraced(function* () {
  const client = yield* AgentsRPCClient;
  return yield* client.ListCodingRepositories();
});

const RepositoriesContent = () => {
  const router = useRouter();
  const { isAdminOrOwner } = useMe();
  const titleOptions = useScrollEdgeTitle(m.common_labels_repositories(), true);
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
  const items: ReadonlyArray<RepositoryItem<(typeof rows)[number]>> = [
    ...(repositories.isError ? [{ kind: "error" as const, key: "error" }] : []),
    ...(repositories.isSuccess && rows.length === 0
      ? [
          { kind: "empty" as const, key: "empty" },
          { kind: "connect" as const, key: "connect" },
        ]
      : []),
    ...rows.map((repository) => ({
      kind: "repository" as const,
      key: repository.repositoryId,
      repository,
    })),
  ];

  const renderRow = (item: RepositoryItem<(typeof rows)[number]>) => {
    if (item.kind === "error") {
      return (
        <SettingsMessageRow
          tone="destructive"
          title={m.settings_agents_repositories_load_failed()}
          actionLabel={m.common_actions_try_again()}
          onAction={() => void repositories.refetch()}
        />
      );
    }
    if (item.kind === "empty") {
      return <SettingsMessageRow tone="secondary" title={m.settings_agents_repositories_empty()} />;
    }
    if (item.kind === "connect") {
      return (
        <SettingsItem
          testID="repositoriesConnectGithubRow"
          size="regular"
          title={m.settings_agents_connect_title({ provider: integrationProviderLabel("Github") })}
          leading={<BrandLogo name="github" />}
          chevron
          onPress={() => router.push("/settings/integrations/github")}
        />
      );
    }

    const { repository } = item;

    return (
      <SettingsItem
        size="regular"
        title={repository.fullName}
        subtitle={linkedLabel(repository.repositoryId)}
        leading={<BrandLogo name="github" />}
        accessibilityLabel={m.settings_agents_repositories_manage_label({
          repository: repository.fullName,
        })}
        chevron
        onPress={() => router.push("/settings/integrations/github")}
      />
    );
  };

  return (
    <>
      <Stack.Screen options={{ headerLargeTitle: false, ...titleOptions }} />
      <SettingsVirtualList
        testID="workspaceAgentRepositoriesScreen"
        label={m.common_labels_repositories()}
        items={items}
        header={<View className="h-6" />}
        empty={null}
        loadingMore={false}
        renderRow={renderRow}
      />
    </>
  );
};

export default function WorkspaceAgentRepositoriesScreen() {
  return (
    <AgentFeatureGate returnTo="/settings">
      <RepositoriesContent />
    </AgentFeatureGate>
  );
}

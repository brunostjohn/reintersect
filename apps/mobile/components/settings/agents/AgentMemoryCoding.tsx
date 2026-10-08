import { m } from "@reintersect/copy/messages";
import { useQuery as useZeroQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { useQuery } from "@tanstack/react-query";
import { Effect } from "effect";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { SettingsActionRow, SettingsMessageRow } from "@/components/settings/SettingsControls";
import { SettingsItem } from "@/components/settings/SettingsItem";
import {
  SettingsCard,
  SettingsFooter,
  SettingsSectionLabel,
} from "@/components/settings/SettingsScaffold";
import { Timestamp } from "@/components/Timestamp";
import { eq } from "@/lib/effect/client";
import { AgentsRPCClient } from "@/lib/effect/rpc";
import { useActiveMemberIds } from "@/lib/member";

const WORKSPACE_REPOSITORY_PREVIEW_LIMIT = 8;

const readWorkspaceCodingMemory = Effect.fnUntraced(function* () {
  const client = yield* AgentsRPCClient;
  return yield* client.WorkspaceCodingMemory();
});

const codingHostLabel = (host: string) => {
  if (host === "claudeCode") return m.mobile_agent_provider_claude_code();
  if (host === "cursor") return m.mobile_mcp_client_cursor();
  if (host === "codex") return m.mobile_mcp_client_codex();
  if (host === "opencode") return m.mobile_mcp_client_opencode();
  return m.settings_agents_coding_host_other();
};

const workspaceTotalsLine = (totals: { contributorCount: number; repositoryCount: number }) => {
  if (totals.contributorCount === 0) return m.settings_agents_coding_totals_empty();
  if (totals.repositoryCount === 0)
    return m.settings_agents_coding_totals_no_runs({ count: totals.contributorCount });
  return m.settings_agents_coding_totals_across({
    count: totals.contributorCount,
    repositories: m.common_counts_repositories({ count: totals.repositoryCount }),
  });
};

const CodingFailure = ({ onRetry }: { onRetry: () => void }) => (
  <SettingsMessageRow
    tone="destructive"
    title={m.settings_agents_coding_load_failed()}
    description={m.common_feedback_check_connection_then_try_again()}
    actionLabel={m.common_actions_try_again()}
    onAction={onRetry}
  />
);

const CodingLoading = () => (
  <View
    accessibilityLabel={m.settings_agents_coding_sessions_loading()}
    className="items-center px-4 py-6"
  >
    <ActivityIndicator />
  </View>
);

const PersonalCodingContent = ({
  nounPlural,
  onRetry,
}: {
  nounPlural: string;
  onRetry: () => void;
}) => {
  const router = useRouter();
  const [sessions, details] = useZeroQuery(queries.memories.codingSessions({}));

  const renderSessions = () => {
    if (details.type === "error" && sessions.length === 0)
      return <CodingFailure onRetry={onRetry} />;
    if (details.type === "unknown" && sessions.length === 0) return <CodingLoading />;
    if (sessions.length === 0) {
      return (
        <SettingsMessageRow
          tone="secondary"
          title={m.settings_agents_coding_sessions_empty_title()}
          description={m.settings_agents_coding_sessions_empty_description({ nounPlural })}
          actionLabel={m.common_actions_install_the_plugin()}
          onAction={() => router.push("/settings/mcp")}
        />
      );
    }
    return sessions.map((session, index) => (
      <SettingsItem
        key={session.id}
        size="regular"
        title={session.repositoryFullName ?? m.settings_agents_coding_no_repository()}
        subtitle={
          session.branch
            ? `${codingHostLabel(session.host)} · ${session.branch}`
            : codingHostLabel(session.host)
        }
        separator={index < sessions.length - 1}
        trailing={<Timestamp timestamp={session.lastEventAt} variant="compact" size="xs" />}
      />
    ));
  };

  return (
    <>
      <SettingsSectionLabel>{m.settings_agents_coding_heading()}</SettingsSectionLabel>
      <SettingsCard>{renderSessions()}</SettingsCard>
      <SettingsFooter>{m.settings_agents_coding_sessions_description()}</SettingsFooter>
    </>
  );
};

export const PersonalCodingSection = ({ nounPlural }: { nounPlural: string }) => {
  const [retry, setRetry] = useState(0);
  return (
    <PersonalCodingContent
      key={retry}
      nounPlural={nounPlural}
      onRetry={() => setRetry((current) => current + 1)}
    />
  );
};

export const WorkspaceCodingSection = () => {
  const router = useRouter();
  const { orgId } = useActiveMemberIds();
  const [showAll, setShowAll] = useState(false);
  const coding = useQuery(
    eq.queryOptions({
      queryKey: ["agents", "workspace-coding-memory", orgId],
      queryFn: readWorkspaceCodingMemory,
      staleTime: 5 * 60_000,
    }),
  );
  if (coding.data?.enabled === false) return null;
  const repositories = coding.data?.repositories ?? [];
  const listed = showAll ? repositories : repositories.slice(0, WORKSPACE_REPOSITORY_PREVIEW_LIMIT);
  const remaining = Math.max(repositories.length - WORKSPACE_REPOSITORY_PREVIEW_LIMIT, 0);
  const totals = coding.data?.totals;

  const renderRepositories = () => {
    if (coding.isError && !coding.data)
      return <CodingFailure onRetry={() => void coding.refetch()} />;
    if (!coding.data) return <CodingLoading />;
    if (repositories.length === 0) {
      return (
        <SettingsMessageRow
          tone="secondary"
          title={m.settings_agents_coding_empty()}
          actionLabel={m.common_actions_install_the_plugin()}
          onAction={() => router.push("/settings/mcp")}
        />
      );
    }
    return (
      <>
        {listed.map((repository, index) => (
          <SettingsItem
            key={repository.repositoryId}
            size="regular"
            title={repository.fullName}
            subtitle={[
              m.settings_agents_coding_session_count({ count: repository.sessionCount }),
              ...(repository.branchCount > 0
                ? [m.settings_agents_coding_branch_count({ count: repository.branchCount })]
                : []),
              m.settings_agents_coding_person_count({ count: repository.contributorCount }),
            ].join(" · ")}
            separator={index < listed.length - 1 || remaining > 0}
            trailing={
              <Timestamp timestamp={repository.lastActivityAt} variant="compact" size="xs" />
            }
          />
        ))}
        {remaining > 0 ? (
          <SettingsActionRow
            label={
              showAll
                ? m.common_actions_show_fewer()
                : m.common_counts_show_more_repositories({ count: remaining })
            }
            onPress={() => setShowAll((current) => !current)}
          />
        ) : null}
      </>
    );
  };

  return (
    <>
      <SettingsSectionLabel>{m.settings_agents_coding_heading()}</SettingsSectionLabel>
      <SettingsCard>{renderRepositories()}</SettingsCard>
      {totals && repositories.length > 0 ? (
        <SettingsFooter>{workspaceTotalsLine(totals)}</SettingsFooter>
      ) : null}
    </>
  );
};

import type { QueryResultType } from "@reintersect/database/zero";
import type { CodingMemoryRow } from "@/components/settings/agents/codingMemoryItems";
import { m } from "@reintersect/copy/messages";
import { useQuery as useZeroQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { useQuery } from "@tanstack/react-query";
import { Effect, Match } from "effect";
import { useRouter } from "expo-router";
import { memo, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import {
  codingMemoryItems,
  personalCodingRows,
  workspaceCodingRows,
} from "@/components/settings/agents/codingMemoryItems";
import { SettingsActionRow, SettingsMessageRow } from "@/components/settings/SettingsControls";
import { SettingsItem } from "@/components/settings/SettingsItem";
import { Timestamp } from "@/components/Timestamp";
import { eq } from "@/lib/effect/client";
import { AgentsRPCClient } from "@/lib/effect/rpc";
import { useActiveMemberIds } from "@/lib/member";

const WORKSPACE_REPOSITORY_PREVIEW_LIMIT = 8;

const readWorkspaceCodingMemory = Effect.fnUntraced(function* () {
  const client = yield* AgentsRPCClient;
  return yield* client.WorkspaceCodingMemory();
});

type CodingSession = QueryResultType<typeof queries.memories.codingSessions>[number];

type CodingRepository = Effect.Effect.Success<
  ReturnType<typeof readWorkspaceCodingMemory>
>["repositories"][number];

type CodingRow = CodingMemoryRow<CodingSession, CodingRepository>;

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

export interface CodingMemoryOptions {
  readonly workspace: boolean;
  readonly enabled: boolean;
}

export const useCodingMemory = ({ workspace, enabled }: CodingMemoryOptions) => {
  const { orgId } = useActiveMemberIds();
  const [showAll, setShowAll] = useState(false);
  const [sessions, details] = useZeroQuery(
    enabled && !workspace && queries.memories.codingSessions({}),
  );
  const coding = useQuery(
    eq.queryOptions({
      queryKey: ["agents", "workspace-coding-memory", orgId],
      queryFn: readWorkspaceCodingMemory,
      staleTime: 5 * 60_000,
      enabled: enabled && workspace,
    }),
  );
  const repositories = coding.data?.repositories ?? [];
  const totals = coding.data?.totals;
  const hidden = workspace && coding.data?.enabled === false;
  const rows = workspace
    ? workspaceCodingRows<CodingSession, CodingRepository>({
        failed: coding.isError && !coding.data,
        loaded: coding.data !== undefined,
        repositories,
        showAll,
        previewLimit: WORKSPACE_REPOSITORY_PREVIEW_LIMIT,
      })
    : personalCodingRows<CodingSession, CodingRepository>({
        failed: details.type === "error",
        loading: details.type === "unknown",
        sessions: sessions ?? [],
      });
  const workspaceFooter =
    totals && repositories.length > 0 ? workspaceTotalsLine(totals) : undefined;

  return {
    items: hidden
      ? []
      : codingMemoryItems({
          header: m.settings_agents_coding_heading(),
          footer: workspace ? workspaceFooter : m.settings_agents_coding_sessions_description(),
          rows,
        }),
    onRetry: () => {
      if (workspace) {
        void coding.refetch();
        return;
      }
      if (details.type === "error") details.retry();
    },
    onToggle: () => setShowAll((current) => !current),
  };
};

export interface CodingRowViewProps {
  row: CodingRow;
  nounPlural: string;
  onRetry: () => void;
  onToggle: () => void;
}

const CodingRowContent = ({ row, nounPlural, onRetry, onToggle }: CodingRowViewProps) => {
  const router = useRouter();

  return Match.value(row).pipe(
    Match.discriminatorsExhaustive("kind")({
      failed: () => <CodingFailure onRetry={onRetry} />,
      loading: () => <CodingLoading />,
      sessionsEmpty: () => (
        <SettingsMessageRow
          tone="secondary"
          title={m.settings_agents_coding_sessions_empty_title()}
          description={m.settings_agents_coding_sessions_empty_description({ nounPlural })}
          actionLabel={m.common_actions_install_the_plugin()}
          onAction={() => router.push("/settings/mcp")}
        />
      ),
      repositoriesEmpty: () => (
        <SettingsMessageRow
          tone="secondary"
          title={m.settings_agents_coding_empty()}
          actionLabel={m.common_actions_install_the_plugin()}
          onAction={() => router.push("/settings/mcp")}
        />
      ),
      session: ({ session }) => (
        <SettingsItem
          size="regular"
          title={session.repositoryFullName ?? m.settings_agents_coding_no_repository()}
          subtitle={
            session.branch
              ? `${codingHostLabel(session.host)} · ${session.branch}`
              : codingHostLabel(session.host)
          }
          separator={false}
          trailing={<Timestamp timestamp={session.lastEventAt} variant="compact" size="xs" />}
        />
      ),
      repository: ({ repository }) => (
        <SettingsItem
          size="regular"
          title={repository.fullName}
          subtitle={[
            m.settings_agents_coding_session_count({ count: repository.sessionCount }),
            ...(repository.branchCount > 0
              ? [m.settings_agents_coding_branch_count({ count: repository.branchCount })]
              : []),
            m.settings_agents_coding_person_count({ count: repository.contributorCount }),
          ].join(" · ")}
          separator={false}
          trailing={<Timestamp timestamp={repository.lastActivityAt} variant="compact" size="xs" />}
        />
      ),
      toggle: ({ showAll, remaining }) => (
        <SettingsActionRow
          label={
            showAll
              ? m.common_actions_show_fewer()
              : m.common_counts_show_more_repositories({ count: remaining })
          }
          onPress={onToggle}
        />
      ),
    }),
  );
};

export const CodingRowView = memo(CodingRowContent);

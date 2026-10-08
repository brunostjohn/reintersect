import type { Connection, ConnectionScope } from "@reintersect/backend/schema";
import { m } from "@reintersect/copy/messages";
import { useZero, useQuery as useZeroQuery } from "@reintersect/database/zero/react";
import { integrationToolkitSlug } from "@reintersect/effect/schema";
import { Text } from "@reintersect/ui-react-native";
import { mutators, queries } from "@reintersect/zero";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Effect } from "effect";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";
import { AgentConnectionList } from "@/components/settings/agents/AgentConnectionList";
import { AgentSettingsUnavailable } from "@/components/settings/agents/AgentSettingsUnavailable";
import {
  AgentToolkitBrowser,
  useToolkitCatalog,
} from "@/components/settings/agents/AgentToolkitBrowser";
import { toolkitConnectionStates } from "@/components/settings/agents/connectionStatus";
import { SettingsScaffold } from "@/components/settings/SettingsScaffold";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { useMe } from "@/hooks/useMe";
import { confirmDestructive } from "@/lib/confirm";
import { eq } from "@/lib/effect/client";
import { ConnectionsRPCClient } from "@/lib/effect/rpc";
import { runMutation } from "@/lib/runMutation";

interface AgentConnectionsProps {
  workspace?: boolean;
  browse?: boolean;
}

interface BeginInput {
  readonly toolkitSlug: string;
  readonly scope: ConnectionScope;
}

const readConnections = Effect.fnUntraced(function* () {
  const client = yield* ConnectionsRPCClient;
  return yield* client.ListConnections();
});

const beginConnection = Effect.fnUntraced(function* ({ toolkitSlug, scope }: BeginInput) {
  const client = yield* ConnectionsRPCClient;
  return yield* client.BeginConnection({ toolkitSlug, scope });
});

const removeConnection = Effect.fnUntraced(function* (connectedAccountId: string) {
  const client = yield* ConnectionsRPCClient;
  return yield* client.RemoveConnection({ connectedAccountId });
});

export const AgentConnections = ({ workspace = false, browse = false }: AgentConnectionsProps) => {
  const scope: ConnectionScope = workspace ? "workspace" : "member";
  const router = useRouter();
  const { toolkitSlug, reason } = useLocalSearchParams<{ toolkitSlug?: string; reason?: string }>();
  const autoStarted = useRef<string | null>(null);
  const z = useZero();
  const { isAdminOrOwner } = useMe();
  const queryClient = useQueryClient();
  const [failure, setFailure] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const nounPlural = useAgentNoun().lowerPlural;
  const toolkits = useToolkitCatalog({ enabled: browse, scope, search });
  const base = workspace ? "/settings/agents/workspace/connectors" : "/settings/agents/connectors";
  const connectionsKey = useMemo(() => ["agentConnections", scope], [scope]);
  const [owned, ownedDetails] = useZeroQuery(
    !workspace && queries.integrations.integrationConnections({}),
  );
  const [workspaceOwned, workspaceOwnedDetails] = useZeroQuery(
    workspace && queries.integrations.workspaceIntegrations({}),
  );

  const connections = useQuery(
    eq.queryOptions({
      queryKey: connectionsKey,
      queryFn: readConnections,
      refetchInterval: pendingId ? 3000 : false,
    }),
  );
  const begin = useMutation(eq.mutationOptions({ mutationFn: beginConnection }));
  const remove = useMutation(eq.mutationOptions({ mutationFn: removeConnection }));

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void queryClient.invalidateQueries({ queryKey: connectionsKey });
    });
    return () => subscription.remove();
  }, [queryClient, connectionsKey]);

  useEffect(() => {
    if (!pendingId) return;
    const pending = connections.data?.find((connection) => connection.id === pendingId);
    if (pending?.status === "ACTIVE") {
      setPendingId(null);
      setFailure(null);
    }
    if (
      pending?.status === "FAILED" ||
      pending?.status === "EXPIRED" ||
      pending?.status === "REVOKED"
    ) {
      setPendingId(null);
      setFailure(m.settings_agents_connectors_connect_failed({ toolkit: pending.toolkitName }));
    }
  }, [connections.data, pendingId]);

  const connect = useCallback(
    async ({ slug, name }: { slug: string; name: string }) => {
      setFailure(null);
      try {
        const result = await begin.mutateAsync({ toolkitSlug: slug, scope });
        if (result.connectedAccountId) setPendingId(result.connectedAccountId);
        if (result.redirectUrl) {
          const browser = await WebBrowser.openAuthSessionAsync(
            result.redirectUrl,
            "com.reintersect.mobile:///",
          );
          if (browser.type !== "success") {
            setPendingId(null);
            setFailure(m.settings_agents_connectors_connect_failed({ toolkit: name }));
            return;
          }
          await queryClient.invalidateQueries({ queryKey: connectionsKey });
        }
        if (!(result.connectedAccountId || result.ownedProvider)) {
          setFailure(m.connections_flow_no_connection_created());
        }
      } catch {
        setFailure(m.settings_agents_connectors_connect_start_failed({ toolkit: name }));
      }
    },
    [begin.mutateAsync, scope, queryClient, connectionsKey],
  );

  useEffect(() => {
    if (browse || !toolkitSlug || !connections.isSuccess || begin.isPending) return;
    const connected = connections.data?.some(
      (connection) =>
        connection.toolkitSlug === toolkitSlug &&
        (connection.scope ?? "member") === scope &&
        connection.status === "ACTIVE",
    );
    if (connected) {
      if (autoStarted.current === toolkitSlug) router.back();
      return;
    }
    if (autoStarted.current === toolkitSlug) return;
    autoStarted.current = toolkitSlug;
    void connect({ slug: toolkitSlug, name: toolkitSlug });
  }, [
    toolkitSlug,
    browse,
    connections.isSuccess,
    connections.data,
    begin.isPending,
    connect,
    router.back,
    scope,
  ]);

  const requestRemove = (connection: Connection) =>
    confirmDestructive({
      title: m.settings_agents_connectors_remove_title({ toolkit: connection.toolkitName }),
      message: m.settings_agents_connectors_remove_description({
        nounPlural,
        toolkit: connection.toolkitName,
      }),
      confirmLabel: m.common_actions_remove(),
      cancelLabel: m.common_actions_cancel(),
      onConfirm: () =>
        remove.mutate(connection.id, {
          onSuccess: () => void queryClient.invalidateQueries({ queryKey: connectionsKey }),
          onError: () =>
            setFailure(
              m.settings_agents_connectors_remove_failed({ toolkit: connection.toolkitName }),
            ),
        }),
    });

  if (workspace && !isAdminOrOwner) {
    return <AgentSettingsUnavailable title={m.common_labels_connectors()} />;
  }

  const scopedConnections = (connections.data ?? []).filter(
    (connection) => (connection.scope ?? "member") === scope,
  );
  const ownedRows = workspace ? [] : (owned ?? []);
  const workspaceRows = workspace
    ? (workspaceOwned ?? []).filter((row) => row.status === "Active")
    : [];
  const ownedReady = workspace
    ? workspaceOwnedDetails?.type === "complete"
    : ownedDetails?.type === "complete";
  const emptyTitle = workspace
    ? m.settings_agents_connectors_workspace_empty_title()
    : m.settings_agents_connectors_empty_title();
  const toolkitStates = toolkitConnectionStates(
    scopedConnections,
    [...ownedRows, ...workspaceRows].map((row) => integrationToolkitSlug(row.provider)),
  );
  const empty =
    connections.isSuccess &&
    ownedReady &&
    scopedConnections.length + ownedRows.length + workspaceRows.length === 0;

  return (
    <SettingsScaffold
      testID={browse ? "agentConnectorBrowseScreen" : "agentConnectorsScreen"}
      title={browse ? m.settings_agents_connectors_browse_title() : m.common_labels_connectors()}
      resetScrollOn={search}
      searchField={browse}
      onEndReached={browse ? toolkits.loadMore : undefined}
    >
      {failure || reason ? (
        <Text className="mx-4 mt-4 text-destructive text-sm">
          {failure ?? m.settings_agents_connect_failure_unknown()}
        </Text>
      ) : null}
      {browse ? (
        <AgentToolkitBrowser
          catalog={toolkits.catalog}
          pending={begin.isPending}
          states={toolkitStates}
          heading={
            workspace
              ? m.settings_agents_connectors_browse_workspace_description({ nounPlural })
              : undefined
          }
          onSearchChange={setSearch}
          onConnect={(toolkit) => void connect(toolkit)}
        />
      ) : (
        <AgentConnectionList
          connections={scopedConnections}
          owned={ownedRows}
          workspaceOwned={workspaceRows}
          busy={begin.isPending}
          loadFailed={connections.isError}
          emptyTitle={empty ? emptyTitle : null}
          footer={
            workspace
              ? m.settings_workspace_connectors_description({ nounLowerPlural: nounPlural })
              : undefined
          }
          onRetry={() => void connections.refetch()}
          onReconnect={(connection) =>
            void connect({ slug: connection.toolkitSlug, name: connection.toolkitName })
          }
          onRemove={requestRemove}
          onRemoveOwned={(provider) =>
            confirmDestructive({
              title: m.settings_agents_connectors_remove_title({ toolkit: provider }),
              confirmLabel: m.common_actions_remove(),
              onConfirm: () =>
                runMutation(z.mutate(mutators.integrations.disconnect({ provider }))),
            })
          }
          onManageOwned={(provider) =>
            router.push(`/settings/integrations/${provider.toLowerCase()}`)
          }
          onAdd={() => router.push(`${base}/add`)}
        />
      )}
    </SettingsScaffold>
  );
};

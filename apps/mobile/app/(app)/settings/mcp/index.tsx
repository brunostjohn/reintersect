import type { McpConnectionRow } from "@/components/settings/agents/mcpConnectionItems";
import { m } from "@reintersect/copy/messages";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Effect } from "effect";
import { CardCell } from "@/components/lists/CardCell";
import { ActionMenuRow } from "@/components/settings/agents/ActionMenuRow";
import { McpSetup } from "@/components/settings/agents/McpSetup";
import { mcpConnectionItems } from "@/components/settings/agents/mcpConnectionItems";
import { SettingsMessageRow } from "@/components/settings/SettingsControls";
import { SettingsList } from "@/components/settings/SettingsList";
import { SettingsSectionChrome } from "@/components/settings/SettingsSectionChrome";
import { confirmDestructive } from "@/lib/confirm";
import { API_URL } from "@/lib/constants";
import { eq } from "@/lib/effect/client";
import { McpRPCClient } from "@/lib/effect/rpc";
import { showToast } from "@/lib/toast";

const MCP_URL = `${API_URL}/mcp`;

const readMcpConnections = Effect.fnUntraced(function* () {
  const client = yield* McpRPCClient;
  return yield* client.ListMcpConnections();
});

const disconnectMcp = Effect.fnUntraced(function* (clientId: string) {
  const client = yield* McpRPCClient;
  return yield* client.DisconnectMcpClient({ clientId });
});

export default function McpSettingsScreen() {
  const queryClient = useQueryClient();
  const queryKey = ["mcpConnections"];
  const connections = useQuery(eq.queryOptions({ queryKey, queryFn: readMcpConnections }));
  const disconnect = useMutation(
    eq.mutationOptions({
      mutationFn: disconnectMcp,
      onSuccess: () => void queryClient.invalidateQueries({ queryKey }),
      onError: () => showToast({ kind: "error", title: m.common_feedback_please_try_again() }),
    }),
  );
  const items = mcpConnectionItems({
    label: m.settings_user_mcp_connected_clients(),
    pending: connections.isPending,
    failed: connections.isError,
    connections: connections.data ?? [],
  });

  const renderRow = (row: McpConnectionRow<NonNullable<typeof connections.data>[number]>) => {
    if (row.kind === "failed") {
      return (
        <SettingsMessageRow
          tone="destructive"
          title={m.settings_user_mcp_load_error_title()}
          actionLabel={m.common_actions_retry()}
          onAction={() => void connections.refetch()}
        />
      );
    }
    if (row.kind === "empty") {
      return (
        <SettingsMessageRow
          tone="secondary"
          title={m.settings_user_mcp_empty_title()}
          description={m.settings_user_mcp_empty_description()}
        />
      );
    }

    const { connection } = row;
    const requestDisconnect = () =>
      confirmDestructive({
        title: m.settings_user_mcp_disconnect_title({ name: connection.name }),
        message: m.settings_user_mcp_disconnect_description({ name: connection.name }),
        confirmLabel: m.common_actions_disconnect(),
        onConfirm: () => disconnect.mutate(connection.clientId),
      });

    return (
      <ActionMenuRow
        title={connection.name}
        subtitle={connection.clientName ?? connection.status}
        menuLabel={m.settings_user_mcp_disconnect_title({ name: connection.name })}
        separator={false}
        items={[
          {
            destructive: true,
            label: m.common_actions_disconnect(),
            onPress: requestDisconnect,
            icon: "unplug",
          },
        ]}
      />
    );
  };

  return (
    <SettingsList
      testID="mcpSettingsScreen"
      title={m.settings_user_nav_mcp()}
      header={<McpSetup serverUrl={MCP_URL} />}
      items={items}
      renderItem={(item) =>
        item.kind === "row" ? (
          <CardCell edge={item.edge} divided>
            {renderRow(item.row)}
          </CardCell>
        ) : (
          <SettingsSectionChrome item={item} variant="section" />
        )
      }
    />
  );
}

import { m } from "@reintersect/copy/messages";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Effect } from "effect";
import { ActionMenuRow } from "@/components/settings/agents/ActionMenuRow";
import { McpSetup } from "@/components/settings/agents/McpSetup";
import { SettingsMessageRow } from "@/components/settings/SettingsControls";
import {
  SettingsCard,
  SettingsScaffold,
  SettingsSectionLabel,
} from "@/components/settings/SettingsScaffold";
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
  const rows = connections.data ?? [];

  return (
    <SettingsScaffold testID="mcpSettingsScreen" title={m.settings_user_nav_mcp()}>
      <McpSetup serverUrl={MCP_URL} />

      {connections.isPending ? null : (
        <>
          <SettingsSectionLabel>{m.settings_user_mcp_connected_clients()}</SettingsSectionLabel>
          <SettingsCard>
            {connections.isError ? (
              <SettingsMessageRow
                tone="destructive"
                title={m.settings_user_mcp_load_error_title()}
                actionLabel={m.common_actions_retry()}
                onAction={() => void connections.refetch()}
              />
            ) : null}
            {connections.isSuccess && rows.length === 0 ? (
              <SettingsMessageRow
                tone="secondary"
                title={m.settings_user_mcp_empty_title()}
                description={m.settings_user_mcp_empty_description()}
              />
            ) : null}
            {rows.map((connection, index) => {
              const requestDisconnect = () =>
                confirmDestructive({
                  title: m.settings_user_mcp_disconnect_title({ name: connection.name }),
                  message: m.settings_user_mcp_disconnect_description({ name: connection.name }),
                  confirmLabel: m.common_actions_disconnect(),
                  onConfirm: () => disconnect.mutate(connection.clientId),
                });
              return (
                <ActionMenuRow
                  key={connection.clientId}
                  title={connection.name}
                  subtitle={connection.clientName ?? connection.status}
                  menuLabel={m.settings_user_mcp_disconnect_title({ name: connection.name })}
                  separator={index < rows.length - 1}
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
            })}
          </SettingsCard>
        </>
      )}
    </SettingsScaffold>
  );
}

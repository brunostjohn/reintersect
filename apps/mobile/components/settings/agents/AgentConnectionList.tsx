import type { Connection, ConnectionStatus } from "@reintersect/backend/schema";
import type { IntegrationProviderValue } from "@reintersect/effect/schema";
import { m } from "@reintersect/copy/messages";
import { integrationProviderLabel } from "@reintersect/effect/schema";
import { Plus } from "lucide-react-native";
import { View } from "react-native";
import { BrandLogo, INTEGRATION_BRANDS } from "@/components/brand/BrandLogo";
import { Icon } from "@/components/native/Icon";
import { ActionMenuRow } from "@/components/settings/agents/ActionMenuRow";
import { ConnectorLogo, connectorName } from "@/components/settings/agents/ConnectorLogo";
import {
  connectionStatusLabel,
  NeedsReconnectionPill,
  needsReconnect,
} from "@/components/settings/agents/connectionStatus";
import { SettingsMessageRow } from "@/components/settings/SettingsControls";
import { SettingsItem } from "@/components/settings/SettingsItem";
import { SettingsCard, SettingsFooter } from "@/components/settings/SettingsScaffold";

const TOOLKIT_LOGO_COLUMN = 24;

export interface OwnedConnectionRow {
  id: string;
  provider: IntegrationProviderValue;
}

interface AgentConnectionListProps {
  connections: readonly Connection[];
  owned: readonly OwnedConnectionRow[];
  workspaceOwned: readonly OwnedConnectionRow[];
  busy: boolean;
  loadFailed: boolean;
  emptyTitle: string | null;
  footer?: string;
  onRetry: () => void;
  onReconnect: (connection: Connection) => void;
  onRemove: (connection: Connection) => void;
  onRemoveOwned: (provider: IntegrationProviderValue) => void;
  onManageOwned: (provider: IntegrationProviderValue) => void;
  onAdd: () => void;
}

const CONNECTED_SINCE_FORMAT = new Intl.DateTimeFormat(undefined, {
  day: "numeric",
  month: "short",
  year: "numeric",
});

const UNSETTLED_STATUSES: ReadonlySet<ConnectionStatus> = new Set([
  "INITIALIZING",
  "INITIATED",
  "INACTIVE",
]);

const connectionSummary = (connection: Connection) => {
  if (UNSETTLED_STATUSES.has(connection.status) || needsReconnect(connection.status)) {
    return connectionStatusLabel(connection.status);
  }
  const connectedAt = Date.parse(connection.createdAt);
  return Number.isFinite(connectedAt)
    ? m.settings_agents_connectors_connected_since({
        date: CONNECTED_SINCE_FORMAT.format(connectedAt).replaceAll(" ", "\u00a0"),
      })
    : m.common_status_connected();
};

export const AgentConnectionList = ({
  connections,
  owned,
  workspaceOwned,
  busy,
  loadFailed,
  emptyTitle,
  footer,
  onRetry,
  onReconnect,
  onRemove,
  onRemoveOwned,
  onManageOwned,
  onAdd,
}: AgentConnectionListProps) => (
  <>
    <View className="h-6" />
    <SettingsCard>
      {loadFailed ? (
        <SettingsMessageRow
          tone="destructive"
          title={m.settings_agents_connectors_load_failed()}
          description={m.settings_agents_connectors_load_failed_description()}
          actionLabel={m.common_actions_retry()}
          onAction={onRetry}
        />
      ) : null}
      {emptyTitle === null ? null : <SettingsMessageRow tone="secondary" title={emptyTitle} />}
      {connections.map((connection) => (
        <ActionMenuRow
          key={connection.id}
          title={connectorName({ name: connection.toolkitName, slug: connection.toolkitSlug })}
          subtitle={connectionSummary(connection)}
          leading={
            <ConnectorLogo
              toolkit={{ name: connection.toolkitName, slug: connection.toolkitSlug }}
            />
          }
          leadingWidth={TOOLKIT_LOGO_COLUMN}
          separator
          titleAccessory={
            needsReconnect(connection.status) ? (
              <NeedsReconnectionPill
                disabled={busy}
                label={m.settings_agents_connectors_reconnect_label({
                  toolkit: connection.toolkitName,
                })}
                onPress={() => onReconnect(connection)}
              />
            ) : undefined
          }
          menuLabel={m.settings_agents_connectors_actions_label({
            toolkit: connection.toolkitName,
          })}
          items={[
            ...(!needsReconnect(connection.status) || busy
              ? []
              : [
                  {
                    label: m.common_actions_reconnect(),
                    onPress: () => onReconnect(connection),
                    icon: "rotate-ccw" as const,
                  },
                ]),
            {
              destructive: true,
              label: m.common_actions_remove(),
              onPress: () => onRemove(connection),
              icon: "trash",
            },
          ]}
        />
      ))}
      {owned.map((row) => (
        <ActionMenuRow
          key={row.id}
          title={integrationProviderLabel(row.provider)}
          subtitle={m.common_status_connected()}
          leading={<BrandLogo name={INTEGRATION_BRANDS[row.provider]} />}
          leadingWidth={TOOLKIT_LOGO_COLUMN}
          separator
          menuLabel={m.settings_agents_connectors_actions_label({ toolkit: row.provider })}
          items={[
            {
              destructive: true,
              label: m.common_actions_remove(),
              onPress: () => onRemoveOwned(row.provider),
              icon: "trash",
            },
          ]}
        />
      ))}
      {workspaceOwned.map((row) => (
        <SettingsItem
          key={row.id}
          size="regular"
          title={integrationProviderLabel(row.provider)}
          subtitle={m.settings_agents_connectors_manage_in_integrations()}
          leading={<BrandLogo name={INTEGRATION_BRANDS[row.provider]} />}
          leadingWidth={TOOLKIT_LOGO_COLUMN}
          chevron
          separator
          onPress={() => onManageOwned(row.provider)}
        />
      ))}
      <SettingsItem
        testID="agentConnectorAddRow"
        size="regular"
        tone="label"
        title={m.settings_agents_connectors_add_label()}
        leading={<Icon icon={Plus} size={16} tone="label" />}
        leadingWidth={TOOLKIT_LOGO_COLUMN}
        separator={false}
        onPress={onAdd}
      />
    </SettingsCard>
    {footer === undefined ? null : <SettingsFooter>{footer}</SettingsFooter>}
  </>
);

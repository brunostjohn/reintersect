import type { Connection, ConnectionStatus } from "@reintersect/backend/schema";
import type { IntegrationProviderValue } from "@reintersect/effect/schema";
import type { ReactElement } from "react";
import type { ConnectionListItem } from "@/components/settings/agents/agentConnectionItems";
import { m } from "@reintersect/copy/messages";
import { integrationProviderLabel } from "@reintersect/effect/schema";
import { Match } from "effect";
import { Plus } from "lucide-react-native";
import { memo } from "react";
import { View } from "react-native";
import { BrandLogo, INTEGRATION_BRANDS } from "@/components/brand/BrandLogo";
import { CardCell } from "@/components/lists/CardCell";
import { Icon } from "@/components/native/Icon";
import { ActionMenuRow } from "@/components/settings/agents/ActionMenuRow";
import { connectionListItems } from "@/components/settings/agents/agentConnectionItems";
import { ConnectorLogo, connectorName } from "@/components/settings/agents/ConnectorLogo";
import {
  connectionStatusLabel,
  NeedsReconnectionPill,
  needsReconnect,
} from "@/components/settings/agents/connectionStatus";
import { SettingsMessageRow } from "@/components/settings/SettingsControls";
import { SettingsItem } from "@/components/settings/SettingsItem";
import { SettingsList } from "@/components/settings/SettingsList";
import { SettingsFooter } from "@/components/settings/SettingsScaffold";

const TOOLKIT_LOGO_COLUMN = 24;

export interface OwnedConnectionRow {
  id: string;
  provider: IntegrationProviderValue;
}

type AgentConnectionItem = ConnectionListItem<Connection, OwnedConnectionRow>;

interface AgentConnectionHandlers {
  busy: boolean;
  onRetry: () => void;
  onReconnect: (connection: Connection) => void;
  onRemove: (connection: Connection) => void;
  onRemoveOwned: (provider: IntegrationProviderValue) => void;
  onManageOwned: (provider: IntegrationProviderValue) => void;
  onAdd: () => void;
}

interface AgentConnectionListProps extends AgentConnectionHandlers {
  title: string;
  testID: string;
  header: ReactElement | null;
  connections: readonly Connection[];
  owned: readonly OwnedConnectionRow[];
  workspaceOwned: readonly OwnedConnectionRow[];
  loadFailed: boolean;
  emptyTitle: string | null;
  footer?: string;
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
        date: CONNECTED_SINCE_FORMAT.format(connectedAt).replaceAll(" ", " "),
      })
    : m.common_status_connected();
};

interface ConnectionRowProps
  extends Pick<AgentConnectionHandlers, "busy" | "onReconnect" | "onRemove"> {
  connection: Connection;
}

const ConnectionRowView = ({ connection, busy, onReconnect, onRemove }: ConnectionRowProps) => (
  <ActionMenuRow
    title={connectorName({ name: connection.toolkitName, slug: connection.toolkitSlug })}
    subtitle={connectionSummary(connection)}
    leading={
      <ConnectorLogo toolkit={{ name: connection.toolkitName, slug: connection.toolkitSlug }} />
    }
    leadingWidth={TOOLKIT_LOGO_COLUMN}
    separator={false}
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
    menuLabel={m.settings_agents_connectors_actions_label({ toolkit: connection.toolkitName })}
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
);

const ConnectionRow = memo(ConnectionRowView);

interface AgentConnectionRowProps {
  item: Exclude<AgentConnectionItem, { kind: "footer" }>;
  handlers: AgentConnectionHandlers;
}

const AgentConnectionRow = ({ item, handlers }: AgentConnectionRowProps) =>
  Match.value(item).pipe(
    Match.discriminatorsExhaustive("kind")({
      failed: () => (
        <SettingsMessageRow
          tone="destructive"
          title={m.settings_agents_connectors_load_failed()}
          description={m.settings_agents_connectors_load_failed_description()}
          actionLabel={m.common_actions_retry()}
          onAction={handlers.onRetry}
        />
      ),
      empty: ({ title }) => <SettingsMessageRow tone="secondary" title={title} />,
      connection: ({ connection }) => (
        <ConnectionRow
          connection={connection}
          busy={handlers.busy}
          onReconnect={handlers.onReconnect}
          onRemove={handlers.onRemove}
        />
      ),
      owned: ({ owned }) => (
        <ActionMenuRow
          title={integrationProviderLabel(owned.provider)}
          subtitle={m.common_status_connected()}
          leading={<BrandLogo name={INTEGRATION_BRANDS[owned.provider]} />}
          leadingWidth={TOOLKIT_LOGO_COLUMN}
          separator={false}
          menuLabel={m.settings_agents_connectors_actions_label({ toolkit: owned.provider })}
          items={[
            {
              destructive: true,
              label: m.common_actions_remove(),
              onPress: () => handlers.onRemoveOwned(owned.provider),
              icon: "trash",
            },
          ]}
        />
      ),
      workspaceOwned: ({ owned }) => (
        <SettingsItem
          size="regular"
          title={integrationProviderLabel(owned.provider)}
          subtitle={m.settings_agents_connectors_manage_in_integrations()}
          leading={<BrandLogo name={INTEGRATION_BRANDS[owned.provider]} />}
          leadingWidth={TOOLKIT_LOGO_COLUMN}
          chevron
          separator={false}
          onPress={() => handlers.onManageOwned(owned.provider)}
        />
      ),
      add: () => (
        <SettingsItem
          testID="agentConnectorAddRow"
          size="regular"
          tone="label"
          title={m.settings_agents_connectors_add_label()}
          leading={<Icon icon={Plus} size={16} tone="label" />}
          leadingWidth={TOOLKIT_LOGO_COLUMN}
          separator={false}
          onPress={handlers.onAdd}
        />
      ),
    }),
  );

export const AgentConnectionList = ({
  title,
  testID,
  header,
  connections,
  owned,
  workspaceOwned,
  loadFailed,
  emptyTitle,
  footer,
  ...handlers
}: AgentConnectionListProps) => (
  <SettingsList<AgentConnectionItem>
    testID={testID}
    title={title}
    header={
      <>
        {header}
        <View className="h-6" />
      </>
    }
    items={connectionListItems({
      connections,
      owned,
      workspaceOwned,
      loadFailed,
      emptyTitle,
      footer,
    })}
    renderItem={(item) =>
      item.kind === "footer" ? (
        <SettingsFooter>{item.text}</SettingsFooter>
      ) : (
        <CardCell edge={item.edge} divided>
          <AgentConnectionRow item={item} handlers={handlers} />
        </CardCell>
      )
    }
  />
);

import type { WorkspaceIntegrationRow } from "@/components/settings/integrations/integrationStatus";
import type { ActivityDetailBodyProps } from "./types";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import {
  integrationProviderLabel,
  WorkspaceIntegrationMetadataSchema,
  workspaceIntegrationRateLimitedUntil,
} from "@reintersect/effect/schema";
import { Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { Option, Schema } from "effect";
import { Unplug } from "lucide-react-native";
import { View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { providerParam } from "@/components/settings/integrations/integrationProviders";
import { integrationDirectoryDetail } from "@/components/settings/integrations/integrationStatus";
import { useWorkspaceIntegrationConnect } from "@/components/settings/integrations/useWorkspaceIntegrationConnect";
import { Timestamp } from "@/components/Timestamp";
import {
  ActivityDetailAction,
  ActivityDetailFact,
  ActivityDetailFrame,
  detailStatus,
} from "./ActivityDetailFrame";
import { ActivitySourceSection } from "./ActivitySourceSection";

const LINE = "text-[13px] text-muted-foreground leading-5";

const decodeMetadata = Schema.decodeUnknownOption(WorkspaceIntegrationMetadataSchema);

const TimedLine = ({ label, at }: { label: string; at: string }) => (
  <View className="flex-row flex-wrap items-center gap-1">
    <Text className={LINE}>{label}</Text>
    <Timestamp timestamp={Date.parse(at)} size="xs" />
  </View>
);

const ConnectionSource = ({ row }: { row: WorkspaceIntegrationRow }) => {
  const granola = Option.getOrNull(decodeMetadata(row.metadata))?.granola ?? null;
  const rateLimitedUntil = Option.getOrNull(
    workspaceIntegrationRateLimitedUntil({ metadata: row.metadata, provider: row.provider }),
  );
  const installedBy = row.installedByMember?.user?.name ?? null;

  return (
    <ActivitySourceSection label={m.activity_source_connection()} note={null}>
      <View testID="activityIntegrationConnection" className="gap-1">
        {row.accountLabel || installedBy ? (
          <Text className={LINE}>
            {m.activity_integration_connected({
              account: row.accountLabel ?? integrationProviderLabel(row.provider),
              name: installedBy ?? m.common_labels_member(),
            })}
          </Text>
        ) : null}
        {rateLimitedUntil ? (
          <TimedLine label={m.activity_integration_rate_limited()} at={rateLimitedUntil} />
        ) : null}
        {granola?.lastDeliveryAt ? (
          <TimedLine label={m.activity_integration_last_delivery()} at={granola.lastDeliveryAt} />
        ) : null}
        {granola?.webhookReason === "plan" ? (
          <Text className={LINE}>{m.settings_workspace_granola_outcome_plan()}</Text>
        ) : null}
        {granola?.webhookReason === "scope" ? (
          <Text className={LINE}>{m.settings_workspace_granola_outcome_scope()}</Text>
        ) : null}
      </View>
    </ActivitySourceSection>
  );
};

export const ActivityIntegrationBody = ({ entry, onOpen }: ActivityDetailBodyProps) => {
  const connect = useWorkspaceIntegrationConnect();
  const [rows, details] = useQuery(queries.integrations.workspaceIntegrations({}));
  const row = rows.find(({ id }) => id === entry.subjectId);
  const live = row !== undefined && row.status === "Active" && row.refreshFailedAt == null;
  const name = row === undefined ? null : integrationProviderLabel(row.provider);

  const reconnect = () => {
    if (row === undefined) return;
    if (row.provider === "Granola") {
      onOpen({
        pathname: "/settings/integrations/[provider]",
        params: { provider: providerParam(row.provider), activity: entry.id },
      });
      return;
    }

    void connect.connect(row.provider);
  };

  return (
    <ActivityDetailFrame
      kind="integration"
      status={detailStatus(row !== undefined, details)}
      missing={m.activity_integration_missing()}
      onRetry={details.type === "error" ? details.retry : undefined}
      statement={live || name === null ? null : m.activity_integration_statement({ name })}
      context={live ? null : (connect.failure ?? m.activity_integration_context())}
      handled={live ? m.activity_integration_reconnected() : null}
      facts={
        row === undefined ? undefined : (
          <ActivityDetailFact lead={<Icon icon={Unplug} size={14} />}>
            {integrationDirectoryDetail(row)}
          </ActivityDetailFact>
        )
      }
      actions={
        row === undefined ? null : (
          <ActivityDetailAction
            testID="activityIntegrationReconnect"
            primary
            label={
              connect.connecting
                ? m.activity_integration_reconnecting()
                : m.activity_integration_reconnect()
            }
            disabled={connect.connecting}
            onPress={reconnect}
          />
        )
      }
    >
      {row === undefined ? null : <ConnectionSource row={row} />}
    </ActivityDetailFrame>
  );
};

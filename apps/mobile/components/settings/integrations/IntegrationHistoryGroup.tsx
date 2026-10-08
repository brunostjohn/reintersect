import type { ConnectorHistoryDays, IntegrationProviderValue } from "@reintersect/effect/schema";
import { m } from "@reintersect/copy/messages";
import { importWindowForPlan } from "@reintersect/effect/schema";
import { InsetGroup } from "@/components/native/InsetGroup";
import { GroupedCheckRow } from "@/components/settings/GroupedRows";

export interface IntegrationHistoryGroupProps {
  provider: IntegrationProviderValue;
  paid: boolean;
  selected: ConnectorHistoryDays;
  onSelect: (days: ConnectorHistoryDays) => void;
}

export const IntegrationHistoryGroup = ({
  provider,
  paid,
  selected,
  onSelect,
}: IntegrationHistoryGroupProps) => {
  const windows = importWindowForPlan(paid);

  return (
    <InsetGroup
      header={m.common_labels_import_history()}
      footer={
        provider === "Granola"
          ? m.settings_workspace_granola_history_description()
          : m.settings_workspace_integrations_history_description()
      }
    >
      {windows.map((days, index) => (
        <GroupedCheckRow
          key={days}
          title={m.common_time_days_plain({ days })}
          selected={selected === days}
          separator={index < windows.length - 1}
          onPress={() => onSelect(days)}
        />
      ))}
    </InsetGroup>
  );
};

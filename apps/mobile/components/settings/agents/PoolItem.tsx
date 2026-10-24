import type { ModelProvider } from "@reintersect/database";
import type { PoolRow, PoolRowAction, PoolSectionItem } from "@/components/settings/agents/types";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { Match } from "effect";
import { Plus, Share2 } from "lucide-react-native";
import { View } from "react-native";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { Icon } from "@/components/native/Icon";
import {
  PoolAccountRow,
  PoolAccountRowSkeleton,
} from "@/components/settings/agents/PoolAccountRow";
import { PROVIDERS, providerName } from "@/components/settings/agents/providerAccounts";
import { SettingsActionRow, SettingsMessageRow } from "@/components/settings/SettingsControls";

interface AddSubscriptionRowProps {
  disabled: boolean;
  onAdd: (provider: ModelProvider) => void;
}

const AddSubscriptionRow = ({ disabled, onAdd }: AddSubscriptionRowProps) => {
  const row = (
    <View
      testID="poolAddSubscription"
      accessibilityRole="button"
      accessibilityLabel={m.settings_agents_pool_add()}
      accessibilityState={{ disabled }}
      className={cn("min-h-12 flex-row items-center gap-3 px-4 py-3", disabled && "opacity-40")}
    >
      <Icon icon={Plus} size={16} tone="label" />
      <Text className="font-medium text-sm">{m.settings_agents_pool_add()}</Text>
    </View>
  );

  if (disabled) return row;

  return (
    <NativeDropdown
      label={m.settings_agents_pool_add_hint()}
      items={PROVIDERS.map((provider) => ({
        label: providerName(provider),
        onPress: () => onAdd(provider),
      }))}
    >
      {row}
    </NativeDropdown>
  );
};

export interface PoolItemProps {
  item: PoolSectionItem;
  now: number;
  addDisabled: boolean;
  onRetry: () => void;
  onAction: (row: PoolRow, action: PoolRowAction) => void;
  onAdd: (provider: ModelProvider) => void;
  onShare: () => void;
}

export const PoolItem = ({
  item,
  now,
  addDisabled,
  onRetry,
  onAction,
  onAdd,
  onShare,
}: PoolItemProps) =>
  Match.value(item).pipe(
    Match.discriminatorsExhaustive("kind")({
      skeleton: () => <PoolAccountRowSkeleton />,
      failed: () => (
        <SettingsMessageRow
          tone="destructive"
          title={m.settings_agents_pool_load_failed()}
          actionLabel={m.common_actions_try_again()}
          onAction={onRetry}
        />
      ),
      status: ({ text }) => (
        <Text className="px-4 py-3.5 text-[13px] text-muted-foreground leading-[18px]">{text}</Text>
      ),
      row: ({ row, actions }) => (
        <PoolAccountRow
          row={row}
          now={now}
          actions={actions}
          onAction={(action) => onAction(row, action)}
        />
      ),
      add: ({ atLimit }) => <AddSubscriptionRow disabled={atLimit || addDisabled} onAdd={onAdd} />,
      share: () => (
        <SettingsActionRow
          testID="poolShareSubscription"
          icon={Share2}
          label={m.settings_agents_pool_share()}
          onPress={onShare}
        />
      ),
    }),
  );

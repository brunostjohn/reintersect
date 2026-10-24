import type { NativeDropdownItem } from "@/components/menus/NativeDropdown";
import type { ProviderAccount } from "@/components/settings/agents/providerAccounts";
import type { PoolRow, PoolRowAction, PoolStatus } from "@/components/settings/agents/types";
import type { NativeIconName } from "@/lib/nativeIcons.generated";
import { m } from "@reintersect/copy/messages";
import { cn, Skeleton, Text } from "@reintersect/ui-react-native";
import { Match } from "effect";
import { Ellipsis, RotateCcw } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { BrandLogo, MODEL_PROVIDER_BRANDS } from "@/components/brand/BrandLogo";
import { guardMenuPress } from "@/components/menus/menuPressGuard";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { Icon } from "@/components/native/Icon";
import { NativeContextMenu } from "@/components/native/NativeContextMenu";
import {
  AccountPill,
  CRITICAL_PILL,
  NEUTRAL_PILL,
  WARNING_PILL,
} from "@/components/settings/agents/AccountPill";
import { accountClock } from "@/components/settings/agents/providerAccounts";
import { UsageMeter } from "@/components/settings/agents/UsageMeter";

interface ActionItem {
  readonly icon: NativeIconName;
  readonly label: () => string;
  readonly destructive: boolean;
}

const ACTION_ITEMS: Record<PoolRowAction, ActionItem> = {
  reconnect: { icon: "rotate-ccw", label: m.settings_agents_pool_reconnect, destructive: false },
  changeReserve: {
    icon: "sliders-horizontal",
    label: m.settings_agents_pool_change_reserve,
    destructive: false,
  },
  stopSharing: {
    icon: "circle-minus",
    label: m.settings_agents_pool_stop_sharing,
    destructive: false,
  },
  remove: { icon: "trash", label: m.settings_agents_pool_remove, destructive: true },
};

const statusPill = (status: PoolStatus, now: number) =>
  Match.value(status).pipe(
    Match.when({ kind: "reconnect" }, () => ({
      label: m.settings_agents_pool_status_reconnect(),
      className: WARNING_PILL,
    })),
    Match.when({ kind: "limited" }, ({ until }) => ({
      label: m.settings_agents_pool_status_limited({ time: accountClock(until, now) }),
      className: CRITICAL_PILL,
    })),
    Match.when({ kind: "ready" }, () => ({
      label: m.settings_agents_pool_status_ready(),
      className: NEUTRAL_PILL,
    })),
    Match.exhaustive,
  );

const PoolUsage = ({ account, now }: { account: ProviderAccount; now: number }) => {
  if (!account.hasUsage) {
    return (
      <Text className="pl-7 text-muted-foreground text-xs">
        {m.settings_agents_usage_none_yet()}
      </Text>
    );
  }
  if (account.meters.length === 0) return null;

  return (
    <View className="gap-3 pl-7">
      {account.meters.map((meter) => (
        <UsageMeter key={meter.key} meter={meter} now={now} />
      ))}
    </View>
  );
};

export interface PoolAccountRowProps {
  row: PoolRow;
  now: number;
  actions: readonly PoolRowAction[];
  onAction: (action: PoolRowAction) => void;
}

export const PoolAccountRow = ({ row, now, actions, onAction }: PoolAccountRowProps) => {
  const status = statusPill(row.status, now);
  const canReconnect = row.status.kind === "reconnect" && actions.includes("reconnect");
  const items: NativeDropdownItem[] = actions.map((action) => ({
    icon: ACTION_ITEMS[action].icon,
    label: ACTION_ITEMS[action].label(),
    destructive: ACTION_ITEMS[action].destructive,
    onPress: () => onAction(action),
  }));

  return (
    <NativeContextMenu items={items} title={row.title} disabled={items.length === 0}>
      <View testID="poolAccountRow" className="gap-2 px-4 py-3">
        <View className="flex-row items-center gap-3">
          <BrandLogo
            name={MODEL_PROVIDER_BRANDS[row.account.provider]}
            size={16}
            tone="secondary"
          />
          <View className="min-h-7 min-w-0 flex-1 flex-row flex-wrap items-center gap-x-2 gap-y-1">
            <Text className="max-w-full font-medium text-sm" numberOfLines={1}>
              {row.title}
            </Text>
            <Text className="text-[13px] text-muted-foreground">{row.qualifier}</Text>
            {row.account.planLabel === null ? null : (
              <AccountPill label={row.account.planLabel} className={NEUTRAL_PILL} />
            )}
            <AccountPill label={status.label} className={cn(status.className, "tabular-nums")} />
          </View>
          <View className="h-7 flex-row items-center gap-1.5">
            {canReconnect ? (
              <Pressable
                onPress={guardMenuPress(() => onAction("reconnect"))}
                accessibilityRole="button"
                accessibilityLabel={m.settings_agents_account_reconnect_label({
                  account: row.title,
                })}
                className="h-8 w-8 items-center justify-center rounded-md border border-input active:bg-muted"
              >
                <Icon icon={RotateCcw} size={14} tone="label" />
              </Pressable>
            ) : null}
            {items.length === 0 ? null : (
              <NativeDropdown items={items} label={row.title}>
                <View
                  accessibilityRole="button"
                  accessibilityLabel={m.settings_agents_account_actions_label({
                    account: row.title,
                  })}
                  className="-mr-2 size-9 items-center justify-center"
                >
                  <Icon icon={Ellipsis} size={16} tone="secondary" />
                </View>
              </NativeDropdown>
            )}
          </View>
        </View>
        <PoolUsage account={row.account} now={now} />
      </View>
    </NativeContextMenu>
  );
};

export const PoolAccountRowSkeleton = () => (
  <View
    accessible
    accessibilityLabel={m.common_status_loading()}
    testID="poolAccountRowSkeleton"
    className="gap-2 px-4 py-3"
  >
    <View className="min-h-7 flex-row items-center gap-3">
      <Skeleton className="size-4 rounded" />
      <Skeleton className="h-4 w-44 max-w-full rounded-md" />
      <Skeleton className="h-4 w-12 rounded-full" />
      <View className="flex-1" />
      <Skeleton className="size-5 rounded-full" />
    </View>
    <View className="gap-3 pl-7">
      {["session", "weekly"].map((meter) => (
        <View key={meter} className="gap-1.5">
          <Skeleton className="h-3 w-32 rounded-md" />
          <Skeleton className="h-1 w-full rounded-full" />
        </View>
      ))}
    </View>
  </View>
);

import type { NativeDropdownItem } from "@/components/menus/NativeDropdown";
import type { AccountStatus, ProviderAccount } from "@/components/settings/agents/providerAccounts";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { Ellipsis, RotateCcw } from "lucide-react-native";
import { memo } from "react";
import { Pressable, View } from "react-native";
import { guardMenuPress } from "@/components/menus/menuPressGuard";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { Icon } from "@/components/native/Icon";
import { NativeContextMenu } from "@/components/native/NativeContextMenu";
import { UsageMeter } from "@/components/settings/agents/UsageMeter";

interface ProviderAccountRowProps {
  account: ProviderAccount;
  now: number;
  onReconnect: (account: ProviderAccount) => void;
  onDisconnect: (account: ProviderAccount) => void;
}

const WARNING_PILL = "bg-amber-500/10 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300";
const CRITICAL_PILL = "bg-destructive/10 text-red-700 dark:bg-destructive/20 dark:text-red-400";

const STATUS_PILL: Record<AccountStatus, string> = {
  extraUsage: WARNING_PILL,
  limited: CRITICAL_PILL,
  modelLimited: WARNING_PILL,
  needsReconnect: WARNING_PILL,
  ok: "",
};

const Pill = ({ label, className }: { label: string; className: string }) => (
  <Text
    className={cn(
      "overflow-hidden rounded-full px-1.5 py-0.5 font-medium text-[11px] leading-4",
      className,
    )}
  >
    {label}
  </Text>
);

const ProviderAccountRowView = ({
  account,
  now,
  onReconnect,
  onDisconnect,
}: ProviderAccountRowProps) => {
  const needsReconnect = account.status === "needsReconnect";
  const reconnect = () => onReconnect(account);
  const items: NativeDropdownItem[] = [
    ...(needsReconnect
      ? [{ icon: "rotate-ccw" as const, label: m.common_actions_reconnect(), onPress: reconnect }]
      : []),
    {
      destructive: true,
      icon: "unplug",
      label: m.common_actions_disconnect(),
      onPress: () => onDisconnect(account),
    },
  ];

  return (
    <NativeContextMenu items={items} title={account.accessibleName}>
      <View testID="providerAccountRow" className="gap-1.5 py-2.5">
        <View className="flex-row items-start gap-2">
          <View className="min-h-7 min-w-0 flex-1 flex-row flex-wrap items-center gap-x-2 gap-y-1">
            <Text className="max-w-full text-sm">{account.accountName}</Text>
            {account.kindLabel === null ? null : (
              <Text className="max-w-full text-[13px] text-muted-foreground">
                {account.kindLabel}
              </Text>
            )}
            {account.planLabel === null ? null : (
              <Pill
                label={account.planLabel}
                className="border border-border text-muted-foreground"
              />
            )}
            {account.statusLabel === null ? null : (
              <Pill label={account.statusLabel} className={STATUS_PILL[account.status]} />
            )}
          </View>
          <View className="h-7 flex-row items-center gap-1.5">
            {needsReconnect ? (
              <Pressable
                onPress={guardMenuPress(reconnect)}
                accessibilityRole="button"
                accessibilityLabel={m.settings_agents_account_reconnect_label({
                  account: account.accessibleName,
                })}
                className="h-8 w-8 items-center justify-center rounded-md border border-input active:bg-muted"
              >
                <Icon icon={RotateCcw} size={14} tone="label" />
              </Pressable>
            ) : null}
            <NativeDropdown items={items} label={account.accessibleName}>
              <View
                accessibilityRole="button"
                accessibilityLabel={m.settings_agents_account_actions_label({
                  account: account.accessibleName,
                })}
                className="-mr-2 size-9 items-center justify-center"
              >
                <Icon icon={Ellipsis} size={16} tone="secondary" />
              </View>
            </NativeDropdown>
          </View>
        </View>
        {account.hasUsage ? (
          <View className="mt-0.5 gap-3">
            {account.meters.map((meter) => (
              <UsageMeter key={meter.key} meter={meter} now={now} />
            ))}
          </View>
        ) : (
          <View className="gap-1.5 pb-0.5">
            <Text className="text-muted-foreground text-xs">
              {m.settings_agents_usage_none_yet()}
            </Text>
            <View className="h-1" />
          </View>
        )}
      </View>
    </NativeContextMenu>
  );
};

export const ProviderAccountRow = memo(ProviderAccountRowView);

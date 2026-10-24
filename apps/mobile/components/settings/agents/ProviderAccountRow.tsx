import type { NativeDropdownItem } from "@/components/menus/NativeDropdown";
import type { AccountStatus, ProviderAccount } from "@/components/settings/agents/providerAccounts";
import type { AccountShare, AccountShareAction } from "@/components/settings/agents/types";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Match } from "effect";
import { Ellipsis, RotateCcw } from "lucide-react-native";
import { memo } from "react";
import { Pressable, View } from "react-native";
import Animated, { LayoutAnimationConfig, useReducedMotion } from "react-native-reanimated";
import { guardMenuPress } from "@/components/menus/menuPressGuard";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { Icon } from "@/components/native/Icon";
import { NativeContextMenu } from "@/components/native/NativeContextMenu";
import { presenceBadgeIn, presenceBadgeOut } from "@/components/native/presenceMotion";
import {
  AccountPill,
  CRITICAL_PILL,
  NEUTRAL_PILL,
  SHARED_PILL,
  WARNING_PILL,
} from "@/components/settings/agents/AccountPill";
import { UsageMeter } from "@/components/settings/agents/UsageMeter";

interface ProviderAccountRowProps {
  account: ProviderAccount;
  now: number;
  share: AccountShare;
  onReconnect: (account: ProviderAccount) => void;
  onDisconnect: (account: ProviderAccount) => void;
  onShareAction: (account: ProviderAccount, action: AccountShareAction) => void;
}

const STATUS_PILL: Record<AccountStatus, string> = {
  extraUsage: WARNING_PILL,
  limited: CRITICAL_PILL,
  modelLimited: WARNING_PILL,
  needsReconnect: WARNING_PILL,
  ok: "",
};

const shareItems = (share: AccountShare, act: (action: AccountShareAction) => void) =>
  Match.value(share).pipe(
    Match.when({ kind: "unshared" }, ({ workspaceName }): NativeDropdownItem[] => [
      {
        icon: "share-2",
        label: m.settings_agents_account_share_with({ workspace: workspaceName }),
        onPress: () => act("share"),
      },
    ]),
    Match.when({ kind: "shared" }, (): NativeDropdownItem[] => [
      {
        icon: "sliders-horizontal",
        label: m.settings_agents_pool_change_reserve(),
        onPress: () => act("changeReserve"),
      },
      {
        icon: "circle-minus",
        label: m.settings_agents_pool_stop_sharing(),
        onPress: () => act("stopSharing"),
      },
    ]),
    Match.orElse((): NativeDropdownItem[] => []),
  );

const ProviderAccountRowView = ({
  account,
  now,
  share,
  onReconnect,
  onDisconnect,
  onShareAction,
}: ProviderAccountRowProps) => {
  const reduceMotion = useReducedMotion();
  const needsReconnect = account.status === "needsReconnect";
  const reconnect = () => onReconnect(account);
  const items: NativeDropdownItem[] = [
    ...(needsReconnect
      ? [{ icon: "rotate-ccw" as const, label: m.common_actions_reconnect(), onPress: reconnect }]
      : []),
    ...shareItems(share, (action) => onShareAction(account, action)),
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
            <LayoutAnimationConfig skipEntering>
              {share.kind === "shared" ? (
                <Animated.View
                  testID="providerAccountShared"
                  entering={presenceBadgeIn(reduceMotion)}
                  exiting={presenceBadgeOut(reduceMotion)}
                >
                  <AccountPill
                    label={m.settings_agents_account_shared_chip()}
                    className={SHARED_PILL}
                  />
                </Animated.View>
              ) : null}
            </LayoutAnimationConfig>
            {account.planLabel === null ? null : (
              <AccountPill label={account.planLabel} className={NEUTRAL_PILL} />
            )}
            {account.statusLabel === null ? null : (
              <AccountPill label={account.statusLabel} className={STATUS_PILL[account.status]} />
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

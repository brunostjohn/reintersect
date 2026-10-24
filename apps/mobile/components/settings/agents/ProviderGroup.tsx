import type { ModelProvider } from "@reintersect/database";
import type { ProviderAccount } from "@/components/settings/agents/providerAccounts";
import type { AccountShare, AccountShareAction } from "@/components/settings/agents/types";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { ChevronDown } from "lucide-react-native";
import { Fragment, useState } from "react";
import { Pressable, View } from "react-native";
import { BrandLogo, MODEL_PROVIDER_BRANDS } from "@/components/brand/BrandLogo";
import { Icon } from "@/components/native/Icon";
import { ProviderAccountRow } from "@/components/settings/agents/ProviderAccountRow";
import { providerName } from "@/components/settings/agents/providerAccounts";

export interface ProviderGroupProps {
  provider: ModelProvider;
  accounts: ReadonlyArray<ProviderAccount>;
  now: number;
  divided: boolean;
  shareOf: (accountId: string) => AccountShare;
  onReconnect: (account: ProviderAccount) => void;
  onDisconnect: (account: ProviderAccount) => void;
  onShareAction: (account: ProviderAccount, action: AccountShareAction) => void;
}

const ProviderIdentity = ({ provider }: { provider: ModelProvider }) => (
  <>
    <BrandLogo name={MODEL_PROVIDER_BRANDS[provider]} size={16} tone="secondary" />
    <Text className="min-w-0 flex-1 font-medium text-sm" numberOfLines={1}>
      {providerName(provider)}
    </Text>
  </>
);

const ProviderCounts = ({ accounts }: { accounts: ReadonlyArray<ProviderAccount> }) => {
  const reconnect = accounts.filter((account) => account.status === "needsReconnect").length;
  const limited = accounts.filter((account) => account.status === "limited").length;
  const ready = accounts.length - reconnect - limited;
  const counts = [
    {
      className: "text-foreground",
      count: ready,
      key: "ready",
      text: m.settings_agents_provider_ready_count({ count: ready }),
    },
    {
      className: "text-red-700 dark:text-red-400",
      count: limited,
      key: "limited",
      text: m.settings_agents_provider_limited_count({ count: limited }),
    },
    {
      className: "text-amber-700 dark:text-amber-300",
      count: reconnect,
      key: "reconnect",
      text: m.settings_agents_provider_reconnect_count({ count: reconnect }),
    },
  ].filter((entry) => entry.count > 0);

  return (
    <View className="flex-row flex-wrap gap-x-1.5 pb-4">
      {counts.map((entry, index) => (
        <Text key={entry.key} className="text-[13px] text-muted-foreground tabular-nums">
          {index > 0 ? "· " : ""}
          <Text className={cn("text-[13px] tabular-nums", entry.className)}>{entry.text}</Text>
        </Text>
      ))}
    </View>
  );
};

export const ProviderGroup = ({
  provider,
  accounts,
  now,
  divided,
  shareOf,
  onReconnect,
  onDisconnect,
  onShareAction,
}: ProviderGroupProps) => {
  const [open, setOpen] = useState(false);
  const collapsible = accounts.length > 1;
  const expanded = !collapsible || open;

  return (
    <View className={cn("px-4 pt-2", divided && "border-border border-t")}>
      {collapsible ? (
        <Pressable
          onPress={() => setOpen((current) => !current)}
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          className="min-h-11 flex-row items-center gap-3.5 active:opacity-60"
        >
          <ProviderIdentity provider={provider} />
          <Text
            className={cn(
              "text-[13px] tabular-nums",
              open ? "text-foreground" : "text-muted-foreground",
            )}
          >
            {m.settings_agents_provider_account_count({ count: accounts.length })}
          </Text>
          <View style={{ transform: [{ rotate: open ? "180deg" : "0deg" }] }}>
            <Icon icon={ChevronDown} size={14} tone={open ? "label" : "secondary"} />
          </View>
        </Pressable>
      ) : (
        <View className="min-h-9 flex-row items-center gap-3.5">
          <ProviderIdentity provider={provider} />
        </View>
      )}
      {collapsible ? <ProviderCounts accounts={accounts} /> : null}
      {expanded ? (
        <View className={cn("pb-1.5", collapsible && "border-border border-t")}>
          {accounts.map((account, index) => (
            <Fragment key={account.id}>
              {index > 0 ? <View className="h-px bg-border" /> : null}
              <ProviderAccountRow
                account={account}
                now={now}
                share={shareOf(account.id)}
                onReconnect={onReconnect}
                onDisconnect={onDisconnect}
                onShareAction={onShareAction}
              />
            </Fragment>
          ))}
        </View>
      ) : null}
    </View>
  );
};

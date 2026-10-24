import type { ProviderAccountRecord } from "@/components/settings/agents/providerAccounts";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { cn, Skeleton, Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { Check } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { BrandLogo, MODEL_PROVIDER_BRANDS } from "@/components/brand/BrandLogo";
import { Icon } from "@/components/native/Icon";
import { AccountPill, NEUTRAL_PILL } from "@/components/settings/agents/AccountPill";
import { shareableAccounts } from "@/components/settings/agents/poolItems";
import { accountIdentity } from "@/components/settings/agents/providerAccounts";
import { SettingsMessageRow } from "@/components/settings/SettingsControls";
import { haptics } from "@/lib/haptics";

const ROW = "min-h-12 flex-row items-center gap-3 px-4 py-2.5";

const SKELETON_ROWS = [0, 1];

export interface ShareAccountPickerProps {
  locked: string | null;
  picked: string | null;
  shares: readonly { readonly authId: string }[];
  onPick: (authId: string) => void;
  onRetry: () => void;
}

interface AccountChoiceProps {
  record: ProviderAccountRecord;
  selected: boolean;
  locked: boolean;
  divided: boolean;
  onPick: (authId: string) => void;
}

const AccountChoice = ({ record, selected, locked, divided, onPick }: AccountChoiceProps) => {
  const identity = accountIdentity(record);
  const content = (
    <>
      <BrandLogo name={MODEL_PROVIDER_BRANDS[record.provider]} size={16} tone="secondary" />
      <Text className="min-w-0 flex-1 text-sm" numberOfLines={1}>
        {identity.accountName}
      </Text>
      {identity.planLabel === null ? null : (
        <AccountPill label={identity.planLabel} className={NEUTRAL_PILL} />
      )}
    </>
  );

  if (locked) {
    return <View className={cn(ROW, divided && "border-border border-t")}>{content}</View>;
  }

  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={identity.accessibleName}
      accessibilityState={{ checked: selected }}
      onPress={() => {
        if (selected) return;
        haptics.select();
        onPick(record.id);
      }}
      className={cn(ROW, "active:bg-muted", divided && "border-border border-t")}
    >
      {content}
      <View className="size-4 items-center justify-center">
        {selected ? <Icon icon={Check} size={16} tone="label" /> : null}
      </View>
    </Pressable>
  );
};

export const ShareAccountPicker = ({
  locked,
  picked,
  shares,
  onPick,
  onRetry,
}: ShareAccountPickerProps) => {
  const [records, details] = useQuery(queries.ai.modelProviders({}));
  const accounts = shareableAccounts({ accounts: records, shares, locked });

  const renderBody = () => {
    if (details.type === "error" && records.length === 0) {
      return (
        <SettingsMessageRow
          tone="destructive"
          title={m.settings_agents_providers_load_failed()}
          actionLabel={m.common_actions_try_again()}
          onAction={onRetry}
        />
      );
    }
    if (details.type === "unknown" && records.length === 0) {
      return SKELETON_ROWS.map((row) => (
        <View key={row} className={cn(ROW, row > 0 && "border-border border-t")}>
          <Skeleton className="size-4 rounded" />
          <Skeleton className="h-4 w-40 rounded-md" />
          <View className="flex-1" />
          <Skeleton className="size-4 rounded-full" />
        </View>
      ));
    }
    if (accounts.length === 0) {
      return (
        <View className={ROW}>
          <Text className="text-[13px] text-muted-foreground">
            {m.settings_agents_pool_share_none()}
          </Text>
        </View>
      );
    }

    return accounts.map((record, index) => (
      <AccountChoice
        key={record.id}
        record={record}
        selected={record.id === picked}
        locked={locked !== null}
        divided={index > 0}
        onPick={onPick}
      />
    ));
  };

  return (
    <View className="gap-2 px-4 pt-2">
      <Text className="font-medium text-sm">{m.settings_agents_pool_share_pick()}</Text>
      <View
        accessibilityRole={locked === null ? "radiogroup" : undefined}
        className="overflow-hidden rounded-xl border border-border"
      >
        {renderBody()}
      </View>
    </View>
  );
};

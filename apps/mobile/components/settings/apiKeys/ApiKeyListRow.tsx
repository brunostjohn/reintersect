import type { NativeMenuItem } from "@/components/native/types";
import type { ApiKeyAction, ApiKeyRowData } from "./types";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { Array, Predicate } from "effect";
import { Ellipsis, KeyRound } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { Icon } from "@/components/native/Icon";
import { NativeContextMenu } from "@/components/native/NativeContextMenu";
import { QualifierChip } from "@/components/settings/members/QualifierChip";
import { accessLabel } from "./apiKeyRows";

const claimMenuTouch = () => undefined;

export interface ApiKeyListRowProps {
  apiKey: ApiKeyRowData;
  onAction: (action: ApiKeyAction, apiKey: ApiKeyRowData) => void;
}

export const ApiKeyListRow = ({ apiKey, onAction }: ApiKeyListRowProps) => {
  const active = apiKey.status === "active";
  const statusLabel =
    apiKey.status === "expired" ? m.common_status_expired() : m.common_status_revoked();
  const access = accessLabel(apiKey.access);
  const menuItems: NativeMenuItem[] = [
    active
      ? {
          destructive: true,
          icon: "circle-off",
          label: m.settings_user_api_keys_revoke_key(),
          onPress: () => onAction("revoke", apiKey),
        }
      : {
          destructive: true,
          icon: "trash-2",
          label: m.settings_user_api_keys_delete_key(),
          onPress: () => onAction("delete", apiKey),
        },
  ];
  const description = Array.join(
    Array.filter(
      [
        apiKey.name,
        active ? null : statusLabel,
        apiKey.maskedKey,
        access,
        apiKey.lastUsed,
        apiKey.expires ?? null,
      ],
      Predicate.isNotNull,
    ),
    ", ",
  );

  return (
    <NativeContextMenu items={menuItems} title={apiKey.name}>
      <View
        testID={`apiKeyRow-${apiKey.id}`}
        className="flex-row items-center gap-3 py-3 pr-2 pl-4"
      >
        <View className="size-8 items-center justify-center rounded-md border border-border">
          <Icon icon={KeyRound} size={16} tone="secondary" />
        </View>
        <View accessible accessibilityLabel={description} className="min-w-0 flex-1 gap-0.5">
          <View className="min-w-0 flex-row items-center gap-1.5">
            <Text
              numberOfLines={1}
              className={cn("shrink font-medium text-sm", !active && "text-muted-foreground")}
            >
              {apiKey.name}
            </Text>
            {active ? null : <QualifierChip label={statusLabel} />}
          </View>
          <View className="min-w-0 flex-row items-center gap-1.5">
            <Text className="shrink-0 font-[Menlo] text-[12px] text-muted-foreground">
              {apiKey.maskedKey}
            </Text>
            <Text className="text-[13px] text-muted-foreground">·</Text>
            <Text numberOfLines={1} className="shrink text-[13px] text-muted-foreground">
              {access}
            </Text>
          </View>
        </View>
        <NativeDropdown items={menuItems} label={apiKey.name}>
          <Pressable
            testID={`apiKeyRowMenu-${apiKey.id}`}
            accessibilityRole="button"
            accessibilityLabel={m.common_a11y_actions_for({ name: apiKey.name })}
            onPress={claimMenuTouch}
            className="size-11 items-center justify-center"
          >
            <Icon icon={Ellipsis} size={16} tone="secondary" />
          </Pressable>
        </NativeDropdown>
      </View>
    </NativeContextMenu>
  );
};

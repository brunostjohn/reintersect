import type { NativeDropdownItem } from "@/components/menus/NativeDropdown";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Ellipsis } from "lucide-react-native";
import { View } from "react-native";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { Icon } from "@/components/native/Icon";
import { NativeContextMenu } from "@/components/native/NativeContextMenu";

export type ApiKeyStatus = "Active" | "Expired" | "Revoked";

interface ApiKeyRowProps {
  name: string;
  preview: string;
  status: ApiKeyStatus;
  readWrite: boolean;
  expires: string;
  lastUsed: string;
  onRevoke: () => void;
}

export const ApiKeyRow = ({
  name,
  preview,
  status,
  readWrite,
  expires,
  lastUsed,
  onRevoke,
}: ApiKeyRowProps) => {
  const items: NativeDropdownItem[] =
    status === "Active"
      ? [
          {
            destructive: true,
            label: m.settings_user_api_keys_revoke_key(),
            onPress: onRevoke,
            icon: "trash",
          },
        ]
      : [];

  return (
    <NativeContextMenu items={items} title={name}>
      <View className="flex-row items-start gap-3 px-4 py-4">
        <View className="min-w-0 flex-1 gap-0.5">
          <Text className="font-medium text-sm" numberOfLines={1}>
            {name}
          </Text>
          <Text className="font-[Menlo] text-muted-foreground text-xs" numberOfLines={1}>
            {preview}
          </Text>
          <Text className="text-[13px] text-muted-foreground leading-[18px]">
            {[
              m.settings_user_api_keys_status({ status }),
              readWrite ? m.common_labels_read_and_write() : m.common_labels_read_only(),
            ].join(" · ")}
          </Text>
          <Text className="text-[13px] text-muted-foreground leading-[18px] tabular-nums">
            {[
              `${m.settings_user_api_keys_expiry()}: ${expires}`,
              `${m.settings_user_api_keys_column_last_used()}: ${lastUsed}`,
            ].join(" · ")}
          </Text>
        </View>
        {items.length > 0 ? (
          <NativeDropdown items={items} label={name}>
            <View
              accessibilityRole="button"
              accessibilityLabel={m.settings_user_api_keys_revoke_named({ name })}
              className="-mr-2 -mt-2.5 size-11 items-center justify-center"
            >
              <Icon icon={Ellipsis} size={16} tone="secondary" />
            </View>
          </NativeDropdown>
        ) : null}
      </View>
    </NativeContextMenu>
  );
};

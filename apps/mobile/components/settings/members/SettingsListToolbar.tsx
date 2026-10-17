import type { NativeMenuItem } from "@/components/native/types";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { ChevronDown, ListFilter } from "lucide-react-native";
import { View } from "react-native";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { Icon } from "@/components/native/Icon";

export interface SettingsFilterButtonProps {
  label: string;
  menuLabel: string;
  active: boolean;
  items: ReadonlyArray<NativeMenuItem>;
  testID?: string;
}

export const SettingsFilterButton = ({
  label,
  menuLabel,
  active,
  items,
  testID,
}: SettingsFilterButtonProps) => (
  <NativeDropdown items={items} label={menuLabel}>
    <View
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={m.common_a11y_filter_trigger({ filter: label })}
      className={cn(
        "h-9 shrink-0 flex-row items-center gap-1.5 rounded-md border border-border px-2.5",
        active && "bg-muted",
      )}
    >
      <Icon icon={ListFilter} size={14} tone="secondary" />
      <Text
        numberOfLines={1}
        className={cn(
          "max-w-[160px] font-medium text-[13px]",
          active ? "text-foreground" : "text-foreground/80",
        )}
      >
        {label}
      </Text>
      <Icon icon={ChevronDown} size={14} tone="secondary" />
    </View>
  </NativeDropdown>
);

export interface SettingsListToolbarProps {
  count: string | undefined;
  filter: SettingsFilterButtonProps;
}

export const SettingsListToolbar = ({ count, filter }: SettingsListToolbarProps) => (
  <View className="mx-4 mt-4 mb-3 min-h-9 flex-row items-center gap-2">
    <Text
      accessibilityLiveRegion="polite"
      numberOfLines={1}
      className="min-w-0 flex-1 text-[13px] text-muted-foreground tabular-nums"
    >
      {count ?? ""}
    </Text>
    <SettingsFilterButton {...filter} />
  </View>
);

export const SettingsListDescription = ({ children }: { children: string }) => (
  <Text className="mx-4 mt-4 text-[13px] text-muted-foreground leading-[18px]">{children}</Text>
);

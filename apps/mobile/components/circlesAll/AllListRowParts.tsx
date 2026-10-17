import type { LucideIcon } from "lucide-react-native";
import type { ReactNode } from "react";
import type { NativeMenuItem } from "@/components/native/types";
import { Checkbox, cn, Text } from "@reintersect/ui-react-native";
import { Ellipsis } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { Icon } from "@/components/native/Icon";

const ROW_GLYPH_SIZE = 12;

export interface SelectableRowProps {
  testID: string;
  label: string;
  selectLabel: string;
  selecting: boolean;
  selected: boolean;
  onPress: () => void;
  onPressIn?: () => void;
  children: ReactNode;
}

export const SelectableRow = ({
  testID,
  label,
  selectLabel,
  selecting,
  selected,
  onPress,
  onPressIn,
  children,
}: SelectableRowProps) => (
  <Pressable
    testID={testID}
    accessibilityRole={selecting ? "checkbox" : "button"}
    accessibilityLabel={selecting ? selectLabel : label}
    accessibilityState={selecting ? { checked: selected } : undefined}
    onPress={onPress}
    onPressIn={onPressIn}
    className={cn(
      "-mx-3 min-h-10 flex-row items-center gap-3 rounded-md px-3 active:bg-muted/50",
      selected && "bg-muted/50",
    )}
  >
    {selecting ? (
      <View pointerEvents="none">
        <Checkbox checked={selected} onCheckedChange={() => undefined} />
      </View>
    ) : null}
    {children}
  </Pressable>
);

export interface RowTitleProps {
  name: string;
  reason: string | undefined;
  strong: boolean;
  muted: boolean;
  accessory?: ReactNode;
}

export const RowTitle = ({ name, reason, strong, muted, accessory }: RowTitleProps) => (
  <View className="min-w-0 flex-1">
    <View className="min-w-0 flex-row items-center gap-1.5">
      <Text
        numberOfLines={1}
        className={cn(
          "shrink text-foreground text-sm",
          strong && "font-medium",
          muted && "text-muted-foreground",
        )}
      >
        {name}
      </Text>
      {accessory}
    </View>
    {reason === undefined ? null : (
      <Text numberOfLines={1} className="text-[13px] text-muted-foreground">
        {reason}
      </Text>
    )}
  </View>
);

export interface RowGlyphProps {
  icon: LucideIcon;
  label: string;
}

export const RowGlyph = ({ icon, label }: RowGlyphProps) => (
  <View accessible accessibilityLabel={label}>
    <Icon icon={icon} size={ROW_GLYPH_SIZE} tone="secondary" />
  </View>
);

export interface RowMenuButtonProps {
  items: ReadonlyArray<NativeMenuItem>;
  title: string;
  accessibilityLabel: string;
}

export const RowMenuButton = ({ items, title, accessibilityLabel }: RowMenuButtonProps) => (
  <NativeDropdown items={items} label={title}>
    <View
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      className="-mr-2 size-11 items-center justify-center"
    >
      <Icon icon={Ellipsis} size={16} tone="secondary" />
    </View>
  </NativeDropdown>
);

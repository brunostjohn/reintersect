import type { ReactNode } from "react";
import type { NativeDropdownItem } from "@/components/menus/NativeDropdown";
import { Ellipsis } from "lucide-react-native";
import { View } from "react-native";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { Icon } from "@/components/native/Icon";
import { NativeContextMenu } from "@/components/native/NativeContextMenu";
import { SettingsItem } from "@/components/settings/SettingsItem";

export interface ActionMenuRowProps {
  title: string;
  subtitle?: string;
  leading?: ReactNode;
  leadingWidth?: number;
  trailing?: ReactNode;
  titleAccessory?: ReactNode;
  items: NativeDropdownItem[];
  menuLabel: string;
  menuTitle?: string;
  separator?: boolean;
  onPress?: () => void;
  testID?: string;
}

export const ActionMenuRow = ({
  title,
  subtitle,
  leading,
  leadingWidth,
  trailing,
  titleAccessory,
  items,
  menuLabel,
  menuTitle = title,
  separator,
  onPress,
  testID,
}: ActionMenuRowProps) => (
  <NativeContextMenu items={items} title={title}>
    <SettingsItem
      testID={testID}
      size="regular"
      title={title}
      subtitle={subtitle}
      titleAccessory={titleAccessory}
      leading={leading}
      leadingWidth={leadingWidth}
      separator={separator}
      onPress={onPress}
      trailing={
        <>
          {trailing}
          <NativeDropdown items={items} label={menuTitle}>
            <View
              accessibilityRole="button"
              accessibilityLabel={menuLabel}
              className="-mr-2 size-11 items-center justify-center"
            >
              <Icon icon={Ellipsis} size={16} tone="secondary" />
            </View>
          </NativeDropdown>
        </>
      }
    />
  </NativeContextMenu>
);

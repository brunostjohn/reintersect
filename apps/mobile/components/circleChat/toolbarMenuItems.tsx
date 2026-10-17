import type { NativeMenuItem } from "@/components/native/types";
import { Stack } from "expo-router";
import { NATIVE_ICONS } from "@/lib/nativeIcons.generated";

const itemIcon = ({ icon }: NativeMenuItem) => (icon ? NATIVE_ICONS[icon] : undefined);

const renderToolbarMenuItem = (item: NativeMenuItem, key: string) =>
  item.submenu ? (
    <Stack.Toolbar.Menu
      key={key}
      inline={item.inline}
      title={item.label === "" ? undefined : item.label}
      icon={itemIcon(item)}
      iconRenderingMode="template"
      destructive={item.destructive}
    >
      {renderToolbarMenuItems(item.submenu, key)}
    </Stack.Toolbar.Menu>
  ) : (
    <Stack.Toolbar.MenuAction
      key={key}
      icon={itemIcon(item)}
      iconRenderingMode="template"
      isOn={item.checked}
      subtitle={item.subtitle}
      destructive={item.destructive}
      disabled={item.disabled}
      onPress={item.onPress}
    >
      {item.label}
    </Stack.Toolbar.MenuAction>
  );

export const renderToolbarMenuItems = (items: ReadonlyArray<NativeMenuItem>, parentKey = "") =>
  items.map((item, index) => renderToolbarMenuItem(item, `${parentKey}/${index}`));

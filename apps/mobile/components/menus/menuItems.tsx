import type * as ContextMenu from "zeego/context-menu";
import type * as DropdownMenu from "zeego/dropdown-menu";
import type { NativeMenuItem } from "@/components/native/types";
import { menuIconStyle, mutedMenuIconStyle } from "@/components/menus/menuIconStyle";
import { whenMenusClose } from "@/components/menus/menuPressGuard";
import { NATIVE_ICONS } from "@/lib/nativeIcons.generated";

type MenuPrimitives = typeof ContextMenu | typeof DropdownMenu;

interface MenuItemsOptions {
  Menu: MenuPrimitives;
  items: ReadonlyArray<NativeMenuItem>;
  parentKey?: string;
}

const itemImage = (Menu: MenuPrimitives, item: NativeMenuItem) =>
  item.icon ? (
    <Menu.ItemImage
      source={NATIVE_ICONS[item.icon]}
      ios={{
        style: item.muted ? mutedMenuIconStyle : menuIconStyle(item.destructive === true),
      }}
    />
  ) : null;

const itemSubtitle = (Menu: MenuPrimitives, item: NativeMenuItem) =>
  item.subtitle === undefined ? null : <Menu.ItemSubtitle>{item.subtitle}</Menu.ItemSubtitle>;

interface MenuItemKeyOptions {
  item: NativeMenuItem;
  parentKey: string;
  index: number;
}

const menuItemKey = ({ item, parentKey, index }: MenuItemKeyOptions) => {
  if (item.label === "") return `${parentKey}#${index}`;
  return parentKey === "" ? item.label : `${parentKey}/${item.label}`;
};

interface RenderMenuItemOptions {
  Menu: MenuPrimitives;
  item: NativeMenuItem;
  key: string;
  parentKey: string;
}

const renderMenuItem = ({ Menu, item, key, parentKey }: RenderMenuItemOptions) => {
  if (item.submenu && item.inline) {
    return (
      <Menu.Group key={key}>
        {item.label === "" ? null : <Menu.Label>{item.label}</Menu.Label>}
        {renderMenuItems({
          Menu,
          items: item.submenu,
          parentKey: item.label === "" ? parentKey : key,
        })}
      </Menu.Group>
    );
  }

  if (item.submenu) {
    return (
      <Menu.Sub key={key}>
        <Menu.SubTrigger
          key={`${key}:trigger`}
          destructive={item.destructive}
          disabled={item.disabled}
        >
          <Menu.ItemTitle>{item.label}</Menu.ItemTitle>
          {itemSubtitle(Menu, item)}
          {itemImage(Menu, item)}
        </Menu.SubTrigger>
        <Menu.SubContent>
          {renderMenuItems({ Menu, items: item.submenu, parentKey: key })}
        </Menu.SubContent>
      </Menu.Sub>
    );
  }

  if (item.checked !== undefined) {
    return (
      <Menu.CheckboxItem
        key={key}
        value={item.checked ? "on" : "off"}
        destructive={item.destructive}
        disabled={item.disabled}
        onValueChange={whenMenusClose(() => item.onPress?.())}
      >
        <Menu.ItemIndicator />
        <Menu.ItemTitle>{item.label}</Menu.ItemTitle>
        {itemSubtitle(Menu, item)}
        {itemImage(Menu, item)}
      </Menu.CheckboxItem>
    );
  }

  return (
    <Menu.Item
      key={key}
      destructive={item.destructive}
      disabled={item.disabled}
      onSelect={item.onPress && whenMenusClose(item.onPress)}
    >
      <Menu.ItemTitle>{item.label}</Menu.ItemTitle>
      {itemSubtitle(Menu, item)}
      {itemImage(Menu, item)}
    </Menu.Item>
  );
};

export const renderMenuItems = ({ Menu, items, parentKey = "" }: MenuItemsOptions) =>
  items.map((item, index) =>
    renderMenuItem({ Menu, item, key: menuItemKey({ index, item, parentKey }), parentKey }),
  );

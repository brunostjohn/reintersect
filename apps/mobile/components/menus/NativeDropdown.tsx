import type { ComponentProps, ReactElement } from "react";
import type { NativeMenuItem } from "@/components/native/types";
import * as Haptics from "expo-haptics";
import * as DropdownMenu from "zeego/dropdown-menu";
import { renderMenuItems } from "@/components/menus/menuItems";

export type NativeDropdownItem = NativeMenuItem;

export interface NativeDropdownProps {
  items: ReadonlyArray<NativeDropdownItem>;
  children: ReactElement;
  label?: string;
  style?: ComponentProps<typeof DropdownMenu.Trigger>["style"];
}

export const NativeDropdown = ({ items, children, label, style }: NativeDropdownProps) => {
  const rootPropsWithNativeStyle = {
    onOpenChange: (open: boolean) => {
      if (open) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    },
    style,
  } as ComponentProps<typeof DropdownMenu.Root>;

  return (
    <DropdownMenu.Root {...rootPropsWithNativeStyle}>
      <DropdownMenu.Trigger style={style}>{children}</DropdownMenu.Trigger>
      <DropdownMenu.Content>
        {label === undefined ? null : <DropdownMenu.Label>{label}</DropdownMenu.Label>}
        {renderMenuItems({ Menu: DropdownMenu, items })}
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  );
};

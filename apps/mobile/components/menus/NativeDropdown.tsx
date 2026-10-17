import type { ComponentProps, ReactElement, RefObject } from "react";
import type { NativeMenuItem } from "@/components/native/types";
import * as Haptics from "expo-haptics";
import { useEffect, useId } from "react";
import * as DropdownMenu from "zeego/dropdown-menu";
import { renderMenuItems } from "@/components/menus/menuItems";
import { markDropdownClosed, markDropdownOpen } from "@/components/menus/menuPressGuard";

export type NativeDropdownItem = NativeMenuItem;

export interface MenuPresenter {
  presentMenu: () => Promise<void>;
}

export interface NativeDropdownProps {
  items: ReadonlyArray<NativeDropdownItem>;
  children: ReactElement;
  label?: string;
  style?: ComponentProps<typeof DropdownMenu.Trigger>["style"];
  presenter?: RefObject<MenuPresenter | null>;
}

export const NativeDropdown = ({
  items,
  children,
  label,
  style,
  presenter,
}: NativeDropdownProps) => {
  const owner = useId();

  useEffect(() => () => markDropdownClosed(owner), [owner]);

  const rootPropsWithNativeStyle = {
    onOpenWillChange: (open: boolean) => {
      if (open) markDropdownOpen(owner);
    },
    onOpenChange: (open: boolean) => {
      if (open) {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        return;
      }

      markDropdownClosed(owner);
    },
    style,
    __unsafeIosProps: presenter === undefined ? undefined : { ref: presenter },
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

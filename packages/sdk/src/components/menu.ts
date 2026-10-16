import type { ReintersectChild } from "@reintersect/jsx";
import type { ActionRef } from "./handles";
import type { ActionIconName, AudienceProps, ConfirmSpec } from "./vocabulary";
import { Match, Option } from "effect";
import { audienceAttr, catalogElement } from "./element";
import { actionRefData } from "./handles";

interface MenuItemBase {
  readonly label: string;
  readonly icon?: ActionIconName;
}

interface ActionItemBase extends MenuItemBase {
  readonly type?: "action";
}

export type MenuActionItem =
  | (ActionItemBase & { readonly action: ActionRef<false>; readonly confirm?: ConfirmSpec })
  | (ActionItemBase & { readonly action: ActionRef<true>; readonly confirm: ConfirmSpec });

export interface MenuLinkItem extends MenuItemBase {
  readonly type: "link";
  readonly href: string;
}

export interface MenuCopyItem extends MenuItemBase {
  readonly type: "copy";
  readonly copy: string;
}

export type MenuItemProps = MenuActionItem | MenuLinkItem | MenuCopyItem;

export interface MenuProps extends AudienceProps {
  readonly label: string;
  readonly icon?: ActionIconName;
  readonly children: ReintersectChild;
}

export interface ActionsProps extends AudienceProps {
  readonly children: ReintersectChild;
}

const actionItemAttrs = (item: MenuActionItem) =>
  Option.match(actionRefData(item.action), {
    onNone: () => {
      throw new TypeError(
        `Menu item "${item.label}" needs an action from the render context (actions.name).`,
      );
    },
    onSome: (ref) => {
      const { destructive } = ref["~reintersect/action"];

      if (destructive && item.confirm === undefined) {
        throw new TypeError(`Menu item "${item.label}" runs a destructive action: add confirm.`);
      }
      return {
        action: item.action,
        confirm: item.confirm,
        icon: item.icon,
        intent: destructive ? "destructive" : undefined,
        itemType: "action",
        label: item.label,
      };
    },
  });

export const menuItemAttrs = (item: MenuItemProps) =>
  Match.value(item).pipe(
    Match.when({ type: "link" }, ({ href, icon, label }) => ({
      href,
      icon,
      itemType: "link",
      label,
    })),
    Match.when({ type: "copy" }, ({ copy, icon, label }) => ({
      copy,
      icon,
      itemType: "copy",
      label,
    })),
    Match.orElse(actionItemAttrs),
  );

export const Menu = ({ audience, children, icon, label }: MenuProps) =>
  catalogElement("uiMenu", { audience: audienceAttr(audience), icon, label }, children);

export const MenuItem = (props: MenuItemProps) =>
  catalogElement("uiMenuItem", menuItemAttrs(props));

export const MenuSeparator = () => catalogElement("uiMenuSeparator", {});

export const Actions = ({ audience, children }: ActionsProps) =>
  catalogElement("uiActions", { audience: audienceAttr(audience) }, children);

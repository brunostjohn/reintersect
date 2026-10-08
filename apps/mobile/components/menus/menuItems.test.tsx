/// <reference types="jest" />

import type { ReactElement, ReactNode } from "react";
import type * as DropdownMenu from "zeego/dropdown-menu";
import { Children, isValidElement } from "react";
import { mutedMenuIconStyle } from "./menuIconStyle";
import { renderMenuItems } from "./menuItems";

const primitive = (name: string) => {
  const Component = ({ children }: { children?: ReactNode }) => children ?? null;
  Component.displayName = name;
  return Component;
};

const Menu = {
  CheckboxItem: primitive("CheckboxItem"),
  Group: primitive("Group"),
  Item: primitive("Item"),
  ItemImage: primitive("ItemImage"),
  ItemIndicator: primitive("ItemIndicator"),
  ItemSubtitle: primitive("ItemSubtitle"),
  ItemTitle: primitive("ItemTitle"),
  Label: primitive("Label"),
  Sub: primitive("Sub"),
  SubContent: primitive("SubContent"),
  SubTrigger: primitive("SubTrigger"),
} as unknown as typeof DropdownMenu;

const childrenOf = (element: ReactElement) =>
  Children.toArray((element.props as { children?: ReactNode }).children).filter(isValidElement);

const named = (elements: readonly ReactElement[], name: string) =>
  elements.find((element) => (element.type as { displayName?: string }).displayName === name) as
    | ReactElement<{ children?: ReactNode; source?: unknown; ios?: unknown }>
    | undefined;

it("puts a branch subtitle and image on its submenu trigger", () => {
  const [sub] = renderMenuItems({
    Menu,
    items: [
      { label: "Fixtures", icon: "flask-conical", subtitle: "Echo", submenu: [{ label: "Echo" }] },
    ],
  });
  const trigger = sub && named(childrenOf(sub), "SubTrigger");
  const triggerParts = trigger ? childrenOf(trigger) : [];

  expect(named(triggerParts, "ItemSubtitle")?.props.children).toBe("Echo");
  expect(named(triggerParts, "ItemImage")).toBeDefined();
});

it("tints a muted item's image grey without template rendering", () => {
  const [item] = renderMenuItems({
    Menu,
    items: [{ label: "Codex", icon: "brand-openai", muted: true, onPress: jest.fn() }],
  });
  const image = item && named(childrenOf(item), "ItemImage");

  expect(image?.props.ios).toEqual({ style: mutedMenuIconStyle });
});

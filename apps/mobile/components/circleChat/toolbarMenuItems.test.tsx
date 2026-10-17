/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { ReactElement, ReactNode } from "react";
import type { NativeMenuItem } from "@/components/native/types";
import { Children, isValidElement } from "react";
import { renderToolbarMenuItems } from "./toolbarMenuItems";

jest.mock("expo-router", () => {
  const primitive = (name: string) => {
    const Component = ({ children }: { children?: unknown }) => children ?? null;
    Component.displayName = name;
    return Component;
  };

  return {
    Stack: { Toolbar: { Menu: primitive("Menu"), MenuAction: primitive("MenuAction") } },
  };
});

jest.mock("@/lib/nativeIcons.generated", () => ({
  NATIVE_ICONS: new Proxy({}, { get: (_target, name) => `icon:${String(name)}` }),
}));

interface ToolbarElementProps {
  readonly children?: ReactNode;
  readonly title?: string;
  readonly inline?: boolean;
  readonly icon?: string;
  readonly subtitle?: string;
  readonly disabled?: boolean;
  readonly destructive?: boolean;
  readonly isOn?: boolean;
  readonly onPress?: () => void;
}

const render = (items: ReadonlyArray<NativeMenuItem>) =>
  renderToolbarMenuItems(items) as ReadonlyArray<ReactElement<ToolbarElementProps>>;

const kind = (element: ReactElement) => (element.type as { displayName?: string }).displayName;

const childrenOf = (element: ReactElement<ToolbarElementProps>) =>
  Children.toArray(element.props.children).filter(isValidElement) as ReadonlyArray<
    ReactElement<ToolbarElementProps>
  >;

describe("renderToolbarMenuItems", () => {
  it("renders a leaf as a menu action carrying its label, icon, subtitle and state", () => {
    const onPress = jest.fn();
    const [action] = render([
      { label: "Add bookmark", icon: "plus", subtitle: "3 left", disabled: true, onPress },
    ]);

    expect(kind(action)).toBe("MenuAction");
    expect(action.props).toMatchObject({
      children: "Add bookmark",
      icon: "icon:plus",
      subtitle: "3 left",
      disabled: true,
      onPress,
    });
    expect(action.props.isOn).toBeUndefined();
  });

  it("renders a submenu as a titled menu holding its items", () => {
    const [menu] = render([{ label: "Docs", submenu: [{ label: "Spec" }, { label: "Plan" }] }]);

    expect(kind(menu)).toBe("Menu");
    expect(menu.props.title).toBe("Docs");
    expect(menu.props.inline).toBeUndefined();
    expect(childrenOf(menu).map((child) => child.props.children)).toEqual(["Spec", "Plan"]);
  });

  it("renders an unlabelled inline group without a title", () => {
    const [group] = render([{ label: "", inline: true, submenu: [{ label: "Add bookmark" }] }]);

    expect(kind(group)).toBe("Menu");
    expect(group.props.inline).toBe(true);
    expect(group.props.title).toBeUndefined();
  });

  it("maps a checked item to an on state", () => {
    const [on, off] = render([
      { label: "Pinned", checked: true },
      { label: "Muted", checked: false },
    ]);

    expect(on.props.isOn).toBe(true);
    expect(off.props.isOn).toBe(false);
  });

  it("keys siblings by position so repeated labels stay unique", () => {
    const [menu] = render([{ label: "Docs", submenu: [{ label: "Spec" }, { label: "Spec" }] }]);
    const keys = childrenOf(menu).map((child) => child.key);

    expect(new Set(keys).size).toBe(2);
  });
});

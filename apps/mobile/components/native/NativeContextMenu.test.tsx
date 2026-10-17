/// <reference types="jest" />

import type { ReactNode } from "react";
import { act, fireEvent, render } from "@testing-library/react-native";
import { Pressable, View } from "react-native";
import {
  guardMenuPress,
  MENU_RELEASE_COMMIT_WAIT_MS,
  menuTouchCancelled,
} from "@/components/menus/menuPressGuard";
import { useMenuTouchClaim } from "@/components/menus/menuTouchClaim";
import { ListRowKeyContext } from "@/lib/lists/listRowKey";
import { NativeContextMenu } from "./NativeContextMenu";

interface MockRootProps {
  onOpenWillChange?: (open: boolean) => void;
  onOpenChange?: (open: boolean) => void;
  __unsafeIosProps?: {
    isContextMenuEnabled?: boolean;
    previewConfig?: { borderRadius?: number };
  };
  children?: ReactNode;
}

const mockRoot: { props: MockRootProps | undefined } = { props: undefined };
const mockRootsByRadius = new Map<number | undefined, MockRootProps>();

jest.mock("zeego/context-menu", () => ({
  Root: (props: MockRootProps) => {
    mockRoot.props = props;
    mockRootsByRadius.set(props.__unsafeIosProps?.previewConfig?.borderRadius, props);
    return props.children;
  },
  Trigger: ({ children }: { children?: ReactNode }) => children,
  Content: () => null,
  Label: () => null,
}));
jest.mock("@reintersect/ui-react-native", () => ({ hslToRgb: () => "rgb(255, 255, 255)" }));
jest.mock("@/hooks/useTheme", () => ({ useTheme: () => ({ elevated: "0 0% 100%" }) }));
jest.mock("@/lib/haptics", () => ({ haptics: { press: jest.fn() } }));
jest.mock("@/components/menus/menuItems", () => ({ renderMenuItems: () => null }));

const ITEMS = [{ label: "Mute", onPress: jest.fn() }];

const openMenu = () =>
  act(() => {
    mockRoot.props?.onOpenWillChange?.(true);
    mockRoot.props?.onOpenChange?.(true);
  });

const closeMenu = () =>
  act(() => {
    mockRoot.props?.onOpenWillChange?.(false);
    mockRoot.props?.onOpenChange?.(false);
  });

const LongPressOwner = () => {
  const claim = useMenuTouchClaim();

  return (
    <Pressable
      testID="chip"
      onPressIn={claim.onPressIn}
      onPressOut={claim.onPressOut}
      onLongPress={jest.fn()}
    />
  );
};

const menuEnabled = () => mockRoot.props?.__unsafeIosProps?.isContextMenuEnabled;

const enabledAtRadius = (radius: number) =>
  mockRootsByRadius.get(radius)?.__unsafeIosProps?.isContextMenuEnabled;

const touchAt = (timestamp: number) => ({ nativeEvent: { timestamp } });

const flushMicrotasks = () => act(async () => undefined);

beforeEach(() => {
  mockRoot.props = undefined;
  mockRootsByRadius.clear();
});

afterEach(() => {
  menuTouchCancelled();
  jest.useRealTimers();
});

it("navigates on a plain tap", () => {
  const onPress = jest.fn();
  const screen = render(
    <NativeContextMenu items={ITEMS}>
      <Pressable testID="row" onPress={onPress} />
    </NativeContextMenu>,
  );

  fireEvent.press(screen.getByTestId("row"));

  expect(onPress).toHaveBeenCalledTimes(1);
});

it("drops the press that ends the long-press which opened the menu", () => {
  const onPress = jest.fn();
  const screen = render(
    <NativeContextMenu items={ITEMS}>
      <Pressable testID="row" onPress={onPress} />
    </NativeContextMenu>,
  );

  openMenu();
  fireEvent.press(screen.getByTestId("row"));
  closeMenu();
  fireEvent.press(screen.getByTestId("row"));

  expect(onPress).toHaveBeenCalledTimes(1);
});

it("navigates on a quick tap that went through the trigger", async () => {
  const onPress = jest.fn();
  const screen = render(
    <NativeContextMenu items={ITEMS}>
      <Pressable testID="row" onPress={onPress} />
    </NativeContextMenu>,
  );
  const row = screen.getByTestId("row");

  fireEvent(row, "touchStart", touchAt(0));
  fireEvent.press(row);
  fireEvent(row, "touchEnd", touchAt(90));
  await flushMicrotasks();

  expect(onPress).toHaveBeenCalledTimes(1);
});

it("drops the press when the menu lifts as the long press is released", async () => {
  jest.useFakeTimers({ doNotFake: ["queueMicrotask"] });
  const onPress = jest.fn();
  const screen = render(
    <NativeContextMenu items={ITEMS}>
      <Pressable testID="row" onPress={onPress} />
    </NativeContextMenu>,
  );
  const row = screen.getByTestId("row");

  fireEvent(row, "touchStart", touchAt(0));
  fireEvent.press(row);
  fireEvent(row, "touchEnd", touchAt(450));
  await flushMicrotasks();
  openMenu();
  act(() => jest.advanceTimersByTime(MENU_RELEASE_COMMIT_WAIT_MS));
  closeMenu();

  expect(onPress).not.toHaveBeenCalled();
});

it("navigates after the wait when a long press is released without a menu", async () => {
  jest.useFakeTimers({ doNotFake: ["queueMicrotask"] });
  const onPress = jest.fn();
  const screen = render(
    <NativeContextMenu items={ITEMS}>
      <Pressable testID="row" onPress={onPress} />
    </NativeContextMenu>,
  );
  const row = screen.getByTestId("row");

  fireEvent(row, "touchStart", touchAt(0));
  fireEvent.press(row);
  fireEvent(row, "touchEnd", touchAt(300));
  await flushMicrotasks();
  act(() => jest.advanceTimersByTime(MENU_RELEASE_COMMIT_WAIT_MS));

  expect(onPress).toHaveBeenCalledTimes(1);
});

it("releases the guard when the row unmounts with its menu open", () => {
  const onPress = jest.fn();
  const menu = render(
    <NativeContextMenu items={ITEMS}>
      <Pressable testID="row" onPress={jest.fn()} />
    </NativeContextMenu>,
  );

  openMenu();
  menu.unmount();
  guardMenuPress(onPress)();

  expect(onPress).toHaveBeenCalledTimes(1);
});

it("leaves a child without a press handler untouched", () => {
  const screen = render(
    <NativeContextMenu items={ITEMS}>
      <View testID="bubble" />
    </NativeContextMenu>,
  );

  expect(screen.getByTestId("bubble").props.onPress).toBeUndefined();
});

it("turns the menu off while a nested long-press owner holds the touch", () => {
  const screen = render(
    <NativeContextMenu items={ITEMS}>
      <View>
        <LongPressOwner />
      </View>
    </NativeContextMenu>,
  );

  expect(menuEnabled()).toBe(true);

  fireEvent(screen.getByTestId("chip"), "pressIn");

  expect(menuEnabled()).toBe(false);

  fireEvent(screen.getByTestId("chip"), "pressOut");

  expect(menuEnabled()).toBe(true);
});

it("keeps the trigger mounted and the menu off while disabled", () => {
  const onPress = jest.fn();
  const tree = (disabled: boolean) => (
    <NativeContextMenu items={ITEMS} disabled={disabled}>
      <Pressable testID="row" onPress={onPress} />
    </NativeContextMenu>
  );
  const screen = render(tree(true));

  expect(menuEnabled()).toBe(false);

  fireEvent.press(screen.getByTestId("row"));

  expect(onPress).toHaveBeenCalledTimes(1);

  screen.rerender(tree(false));

  expect(menuEnabled()).toBe(true);
});

it("turns every enclosing menu off for a claim under a nested trigger", () => {
  const screen = render(
    <NativeContextMenu items={ITEMS} previewRadius={8}>
      <View>
        <NativeContextMenu items={ITEMS} previewRadius={12}>
          <View>
            <LongPressOwner />
          </View>
        </NativeContextMenu>
      </View>
    </NativeContextMenu>,
  );

  fireEvent(screen.getByTestId("chip"), "pressIn");

  expect([enabledAtRadius(8), enabledAtRadius(12)]).toEqual([false, false]);

  fireEvent(screen.getByTestId("chip"), "pressOut");

  expect([enabledAtRadius(8), enabledAtRadius(12)]).toEqual([true, true]);
});

it("drops the lifted card when the row is reused for another item", () => {
  const tree = (rowKey: string) => (
    <ListRowKeyContext.Provider value={rowKey}>
      <NativeContextMenu items={ITEMS}>
        <Pressable testID="row" onPress={jest.fn()} />
      </NativeContextMenu>
    </ListRowKeyContext.Provider>
  );
  const screen = render(tree("row-1"));
  const triggerStyle = () => screen.UNSAFE_getAllByProps({ collapsable: false })[0]?.props.style;

  openMenu();

  expect(triggerStyle()).toMatchObject({ borderRadius: 16 });

  screen.rerender(tree("row-2"));

  expect(triggerStyle()).toBeUndefined();
});

it("keeps the lifted card while the same row only moves in the list", () => {
  const tree = () => (
    <ListRowKeyContext.Provider value="row-1">
      <NativeContextMenu items={ITEMS}>
        <Pressable testID="row" onPress={jest.fn()} />
      </NativeContextMenu>
    </ListRowKeyContext.Provider>
  );
  const screen = render(tree());
  const triggerStyle = () => screen.UNSAFE_getAllByProps({ collapsable: false })[0]?.props.style;

  openMenu();
  screen.rerender(tree());

  expect(triggerStyle()).toMatchObject({ borderRadius: 16 });
});

it("lifts the card outside a list", () => {
  const screen = render(
    <NativeContextMenu items={ITEMS}>
      <Pressable testID="row" onPress={jest.fn()} />
    </NativeContextMenu>,
  );
  const triggerStyle = () => screen.UNSAFE_getAllByProps({ collapsable: false })[0]?.props.style;

  openMenu();

  expect(triggerStyle()).toMatchObject({ borderRadius: 16 });

  closeMenu();

  expect(triggerStyle()).toBeUndefined();
});

it("turns the menu back on when the row is reused while a nested owner holds the touch", () => {
  const tree = (rowKey: string) => (
    <ListRowKeyContext.Provider value={rowKey}>
      <NativeContextMenu items={ITEMS}>
        <View>
          <LongPressOwner />
        </View>
      </NativeContextMenu>
    </ListRowKeyContext.Provider>
  );
  const screen = render(tree("row-1"));

  fireEvent(screen.getByTestId("chip"), "pressIn");

  expect(menuEnabled()).toBe(false);

  screen.rerender(tree("row-2"));

  expect(menuEnabled()).toBe(true);
});

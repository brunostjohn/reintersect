/// <reference types="jest" />

import type { ReactNode, RefObject } from "react";
import type { LayoutChangeEvent } from "react-native";
import { act, fireEvent, render, renderHook } from "@testing-library/react-native";
import { Pressable } from "react-native";
import { BlockDropdown } from "./BlockDropdown";
import { BlockLiveContext } from "./live";
import { BlockWidthContext, useMeasuredWidth } from "./width";

const mockPresent = jest.fn(() => Promise.resolve());

jest.mock("@/components/menus/NativeDropdown", () => {
  const { View } = require("react-native");
  const { useImperativeHandle } = jest.requireActual<typeof import("react")>("react");

  return {
    NativeDropdown: ({
      children,
      presenter,
    }: {
      children: ReactNode;
      presenter?: RefObject<{ presentMenu: () => Promise<void> } | null>;
    }) => {
      useImperativeHandle(presenter, () => ({ presentMenu: mockPresent }));

      return <View testID="native-dropdown">{children}</View>;
    },
  };
});

const layoutAt = (width: number) =>
  ({ nativeEvent: { layout: { x: 0, y: 0, width, height: 20 } } }) as LayoutChangeEvent;

describe("BlockDropdown", () => {
  const menu = (live: boolean) => (
    <BlockLiveContext value={live}>
      <BlockDropdown items={[{ label: "Retry", onPress: () => undefined }]}>
        <Pressable testID="trigger" />
      </BlockDropdown>
    </BlockLiveContext>
  );

  it("mounts the native menu only while the block is live", () => {
    const screen = render(menu(false));

    expect(screen.queryByTestId("native-dropdown")).toBeNull();
    expect(screen.getByTestId("blockDropdown-dormant")).toBeTruthy();
    expect(screen.getByTestId("trigger")).toBeTruthy();

    screen.rerender(menu(true));

    expect(screen.getByTestId("native-dropdown")).toBeTruthy();
    expect(screen.queryByTestId("blockDropdown-dormant")).toBeNull();
  });

  describe("a touch that lands while dormant", () => {
    const at = (pageX: number, pageY: number) => ({ nativeEvent: { pageX, pageY } });
    const standIn = (screen: ReturnType<typeof render>) =>
      screen.getByTestId("blockDropdown-dormant");

    beforeEach(() => {
      jest.useFakeTimers();
      mockPresent.mockClear();
    });

    afterEach(() => jest.useRealTimers());

    it("opens the menu on the next frame after a real tap that woke the row", () => {
      const screen = render(menu(false));

      fireEvent(standIn(screen), "pressIn", at(40, 40));
      screen.rerender(menu(true));

      expect(screen.queryByTestId("native-dropdown")).toBeNull();

      fireEvent.press(standIn(screen), at(43, 42));

      expect(screen.getByTestId("native-dropdown")).toBeTruthy();
      expect(mockPresent).not.toHaveBeenCalled();

      act(() => jest.runOnlyPendingTimers());

      expect(mockPresent).toHaveBeenCalledTimes(1);
    });

    it("never opens for a drag that starts on the trigger", () => {
      const screen = render(menu(false));

      fireEvent(standIn(screen), "pressIn", at(40, 40));
      screen.rerender(menu(true));
      fireEvent(standIn(screen), "pressOut", at(40, 120));
      act(() => jest.runOnlyPendingTimers());

      expect(screen.getByTestId("native-dropdown")).toBeTruthy();
      expect(mockPresent).not.toHaveBeenCalled();
    });

    it("never opens when the finger travelled before release", () => {
      const screen = render(menu(false));

      fireEvent(standIn(screen), "pressIn", at(40, 40));
      screen.rerender(menu(true));
      fireEvent.press(standIn(screen), at(40, 64));
      act(() => jest.runOnlyPendingTimers());

      expect(mockPresent).not.toHaveBeenCalled();
    });

    it("never opens after a tap that only stopped a fling", () => {
      const screen = render(menu(false));

      fireEvent(standIn(screen), "touchStart", at(40, 40));
      fireEvent(standIn(screen), "touchEnd", at(40, 40));
      screen.rerender(menu(true));
      act(() => jest.runOnlyPendingTimers());

      expect(screen.getByTestId("native-dropdown")).toBeTruthy();
      expect(mockPresent).not.toHaveBeenCalled();
    });

    it("never opens later for a press on a row that did not wake", () => {
      const screen = render(menu(false));

      fireEvent(standIn(screen), "pressIn", at(40, 40));
      fireEvent.press(standIn(screen), at(40, 40));
      screen.rerender(menu(true));
      act(() => jest.runOnlyPendingTimers());

      expect(mockPresent).not.toHaveBeenCalled();
    });
  });
});

describe("useMeasuredWidth", () => {
  const atHostWidth = ({ children }: { children: ReactNode }) => (
    <BlockWidthContext value={314}>{children}</BlockWidthContext>
  );

  it("keeps the host's width without a second render when layout agrees", () => {
    const renders = { count: 0 };
    const { result } = renderHook(
      () => {
        renders.count += 1;

        return useMeasuredWidth(34);
      },
      { wrapper: atHostWidth },
    );

    expect(result.current.width).toBe(280);

    act(() => result.current.onLayout(layoutAt(280)));

    expect(renders.count).toBe(1);

    act(() => result.current.onLayout(layoutAt(296)));

    expect(result.current.width).toBe(296);
  });
});

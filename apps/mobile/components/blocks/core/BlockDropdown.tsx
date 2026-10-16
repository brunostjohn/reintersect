import type { GestureResponderEvent } from "react-native";
import type { MenuPresenter, NativeDropdownProps } from "@/components/menus/NativeDropdown";
import { useEffect, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { useBlockLive } from "./live";

const TAP_SLOP_PT = 10;

interface TouchPoint {
  readonly pageX: number;
  readonly pageY: number;
}

const pointOf = ({ nativeEvent }: GestureResponderEvent): TouchPoint => ({
  pageX: nativeEvent.pageX,
  pageY: nativeEvent.pageY,
});

const withinSlop = (from: TouchPoint | undefined, to: TouchPoint) =>
  from !== undefined && Math.hypot(to.pageX - from.pageX, to.pageY - from.pageY) < TAP_SLOP_PT;

export const BlockDropdown = ({
  items,
  label,
  children,
}: Omit<NativeDropdownProps, "presenter" | "style">) => {
  const live = useBlockLive();
  const presenter = useRef<MenuPresenter>(null);
  const pressStart = useRef<TouchPoint>(undefined);
  const [holding, setHolding] = useState(false);
  const [opening, setOpening] = useState(false);

  useEffect(() => {
    if (!opening) return;

    const frame = requestAnimationFrame(() => {
      setOpening(false);
      void presenter.current?.presentMenu();
    });

    return () => cancelAnimationFrame(frame);
  }, [opening]);

  if (live && !holding) {
    return (
      <NativeDropdown items={items} label={label} presenter={presenter}>
        {children}
      </NativeDropdown>
    );
  }

  return (
    <Pressable
      testID="blockDropdown-dormant"
      accessible={false}
      pointerEvents="box-only"
      onPressIn={(event) => {
        pressStart.current = pointOf(event);
        setHolding(true);
      }}
      onPressOut={() => setHolding(false)}
      onPress={(event) => {
        setHolding(false);
        if (live && withinSlop(pressStart.current, pointOf(event))) setOpening(true);
      }}
    >
      <View>{children}</View>
    </Pressable>
  );
};

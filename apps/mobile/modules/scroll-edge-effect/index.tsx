import type { ReactNode } from "react";
import type { StyleProp, ViewProps, ViewStyle } from "react-native";
import { requireNativeView, requireOptionalNativeModule } from "expo";
import { View } from "react-native";

export interface ScrollEdgeEffectProps {
  edge?: "top" | "bottom";
  effect?: "soft" | "hard" | "hidden";
  floating?: boolean;
  pointerEvents?: ViewProps["pointerEvents"];
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}

const NativeScrollEdgeEffect =
  requireOptionalNativeModule("ScrollEdgeEffect") === null
    ? null
    : requireNativeView<ScrollEdgeEffectProps>("ScrollEdgeEffect");

export const ScrollEdgeEffect = ({
  edge,
  effect,
  floating,
  pointerEvents,
  style,
  children,
}: ScrollEdgeEffectProps) =>
  NativeScrollEdgeEffect ? (
    <NativeScrollEdgeEffect
      edge={edge}
      effect={effect}
      floating={floating}
      pointerEvents={pointerEvents}
      style={style}
    >
      {children}
    </NativeScrollEdgeEffect>
  ) : (
    <View pointerEvents={pointerEvents} style={style}>
      {children}
    </View>
  );

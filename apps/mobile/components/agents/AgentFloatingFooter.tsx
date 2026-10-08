import type { ReactNode } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ScrollEdgeEffect } from "@/modules/scroll-edge-effect";

export interface AgentFloatingFooterProps {
  children: ReactNode;
  keyboardShown: boolean;
  onHeight: (height: number) => void;
}

export const AgentFloatingFooter = ({
  children,
  keyboardShown,
  onHeight,
}: AgentFloatingFooterProps) => {
  const insets = useSafeAreaInsets();

  return (
    <View
      pointerEvents="box-none"
      className="absolute inset-x-0 bottom-0"
      onLayout={(event) => onHeight(event.nativeEvent.layout.height)}
    >
      <ScrollEdgeEffect
        edge="bottom"
        floating
        pointerEvents="box-none"
        style={{ paddingBottom: keyboardShown ? 0 : insets.bottom }}
      >
        {children}
      </ScrollEdgeEffect>
    </View>
  );
};

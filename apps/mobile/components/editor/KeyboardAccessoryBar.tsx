import type { ReactNode } from "react";
import { View } from "react-native";
import { GlassSurface } from "@/components/GlassButton";

const KEYBOARD_GAP = 6;

const CAPSULE_RADIUS = 24;

export interface KeyboardAccessoryBarProps {
  readonly children: ReactNode;
}

export const KeyboardAccessoryBar = ({ children }: KeyboardAccessoryBarProps) => (
  <View style={{ paddingBottom: KEYBOARD_GAP }}>
    <GlassSurface radius={CAPSULE_RADIUS} className="px-1">
      {children}
    </GlassSurface>
  </View>
);

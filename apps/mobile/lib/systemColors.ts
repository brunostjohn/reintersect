import type { ColorValue } from "react-native";
import { Platform, PlatformColor } from "react-native";

export const SYSTEM_ORANGE = Platform.select<ColorValue>({
  default: "#FF9500",
  ios: PlatformColor("systemOrange"),
});

export const SYSTEM_GRAY = Platform.select<ColorValue>({
  default: "#8E8E93",
  ios: PlatformColor("systemGray"),
});

import { Platform } from "react-native";

export const MONO_FONT_CLASS = Platform.select({
  ios: "font-[Menlo]",
  default: "font-[monospace]",
});

import { StyleSheet } from "react-native";
import { byScheme, PRESSED_OPACITY, ROW_FONT } from "@/components/chat/rows/rowStyles";

export const chipStyles = StyleSheet.create({
  chip: { borderCurve: "continuous", borderRadius: 999 },
  compact: { height: 24 },
  darkLift: { boxShadow: "0 1px 2px rgba(0, 0, 0, 0.28)" },
  edge: { borderCurve: "continuous", borderRadius: 999, borderWidth: 1.5 },
  frame: {
    alignItems: "center",
    columnGap: 6,
    flexDirection: "row",
    paddingLeft: 10,
    paddingRight: 10,
    rowGap: 6,
  },
  layers: { borderCurve: "continuous", borderRadius: 999, overflow: "hidden" },
  lightLift: { boxShadow: "0 1px 2px rgba(9, 9, 11, 0.05)" },
  pressed: { opacity: PRESSED_OPACITY },
  regular: { height: 28 },
});

export const COUNT_STYLES = byScheme((theme) =>
  StyleSheet.create({
    compact: {
      ...ROW_FONT,
      color: theme.foreground,
      fontSize: 11,
      fontWeight: "500",
      lineHeight: 15,
    },
    regular: {
      ...ROW_FONT,
      color: theme.foreground,
      fontSize: 12,
      fontWeight: "500",
      lineHeight: 16,
    },
  }),
);

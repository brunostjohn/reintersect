import { hslWithAlpha } from "@reintersect/ui-react-native/theme";
import { StyleSheet } from "react-native";
import { byScheme, FILL_ROW, PRESSED_OPACITY, ROW_FONT } from "./rowStyles";

const SEMIBOLD = { ...ROW_FONT, fontSize: 14, fontWeight: "600", lineHeight: 20 } as const;

const CARD = {
  borderRadius: 12,
  borderWidth: 1,
  columnGap: 4,
  marginTop: 4,
  maxWidth: 576,
  paddingBottom: 10,
  paddingLeft: 12,
  paddingRight: 12,
  paddingTop: 10,
  rowGap: 4,
} as const;

export const ANCHOR_SCHEMED = byScheme((theme) =>
  StyleSheet.create({
    activity: {
      ...ROW_FONT,
      color: theme.mutedForeground,
      flexShrink: 1,
      fontSize: 12,
      lineHeight: 16,
      minWidth: 0,
    },
    card: { ...CARD, borderColor: hslWithAlpha(theme.border, 0.7) },
    cardPressed: {
      ...CARD,
      backgroundColor: hslWithAlpha(theme.muted, 0.4),
      borderColor: hslWithAlpha(theme.border, 0.7),
    },
    machineTitle: { ...SEMIBOLD, color: theme.mutedForeground, flexShrink: 1, minWidth: 0 },
    name: { ...SEMIBOLD, color: theme.foreground },
    opening: {
      ...ROW_FONT,
      color: hslWithAlpha(theme.foreground, 0.8),
      fontSize: 13,
      lineHeight: 20,
    },
    title: { ...SEMIBOLD, color: theme.foreground, flexShrink: 1, minWidth: 0 },
  }),
);

export const anchorStyles = StyleSheet.create({
  author: { flexShrink: 1, minWidth: 0 },
  authorPressed: { flexShrink: 1, minWidth: 0, opacity: PRESSED_OPACITY },
  avatar: { flexShrink: 0, width: 32 },
  avatarPressed: { flexShrink: 0, opacity: PRESSED_OPACITY, width: 32 },
  body: { ...FILL_ROW, minWidth: 0 },
  columns: { columnGap: 12, flexDirection: "row", rowGap: 12 },
  faces: { marginLeft: "auto" },
  footer: { alignItems: "center", columnGap: 8, flexDirection: "row", minWidth: 0, rowGap: 8 },
  header: {
    alignItems: "center",
    columnGap: 8,
    flexDirection: "row",
    minHeight: 20,
    minWidth: 0,
    rowGap: 8,
  },
  surface: { paddingBottom: 2, paddingLeft: 16, paddingRight: 16, paddingTop: 12 },
  titleLine: {
    alignItems: "center",
    columnGap: 12,
    flexDirection: "row",
    minWidth: 0,
    rowGap: 12,
  },
});

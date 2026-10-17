import { hslWithAlpha } from "@reintersect/ui-react-native/theme";
import { StyleSheet } from "react-native";
import { byScheme, FILL_ROW, ROW_FONT } from "@/components/chat/rows/rowStyles";

const RADIUS_LG = 10;
const MUTED_PRESS_ALPHA = 0.4;

export const agentRowStyles = StyleSheet.create({
  row: {
    alignItems: "center",
    borderRadius: RADIUS_LG,
    columnGap: 12,
    flexDirection: "row",
    paddingLeft: 12,
    paddingRight: 10,
    paddingVertical: 8,
    rowGap: 12,
  },
  body: { ...FILL_ROW, columnGap: 2, minWidth: 0, rowGap: 2 },
  titleLine: { alignItems: "flex-start", flexDirection: "row" },
  trailing: { alignItems: "center", columnGap: 8, flexDirection: "row", rowGap: 8 },
});

export const AGENT_ROW_SCHEMED = byScheme((theme) =>
  StyleSheet.create({
    rowPressed: {
      ...agentRowStyles.row,
      backgroundColor: hslWithAlpha(theme.muted, MUTED_PRESS_ALPHA),
    },
    title: {
      ...ROW_FONT,
      color: theme.foreground,
      flexShrink: 1,
      fontSize: 14,
      fontWeight: "500",
      lineHeight: 20,
    },
    titleUnread: {
      ...ROW_FONT,
      color: theme.foreground,
      flexShrink: 1,
      fontSize: 14,
      fontWeight: "600",
      lineHeight: 20,
    },
    titleUntitled: {
      ...ROW_FONT,
      color: theme.mutedForeground,
      flexShrink: 1,
      fontSize: 14,
      fontWeight: "500",
      lineHeight: 20,
    },
    titleUntitledUnread: {
      ...ROW_FONT,
      color: theme.mutedForeground,
      flexShrink: 1,
      fontSize: 14,
      fontWeight: "600",
      lineHeight: 20,
    },
    time: {
      ...ROW_FONT,
      color: theme.mutedForeground,
      fontSize: 12,
      fontVariant: ["tabular-nums" as const],
      lineHeight: 16,
      minWidth: 24,
      textAlign: "right",
    },
    timeUnread: {
      ...ROW_FONT,
      color: theme.foreground,
      fontSize: 12,
      fontVariant: ["tabular-nums" as const],
      fontWeight: "500",
      lineHeight: 16,
      minWidth: 24,
      textAlign: "right",
    },
  }),
);

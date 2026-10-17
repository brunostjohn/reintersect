/** @jsxImportSource react */
import { hslWithAlpha } from "@reintersect/ui-react-native/theme";
import { StyleSheet, Text, View } from "react-native";
import { DIVIDER_HEIGHT_PX } from "@/components/chat/model/divider";
import { useResolvedScheme } from "@/hooks/useTheme";
import { byScheme, FILL_ROW, ROW_FONT } from "./rowStyles";

const LABEL = {
  ...ROW_FONT,
  flexShrink: 0,
  fontSize: 12,
  fontWeight: "500",
  lineHeight: 16,
} as const;
const RULE = { ...FILL_ROW, height: 1, marginLeft: 4, minWidth: 24 } as const;

const SCHEMED = byScheme((theme) =>
  StyleSheet.create({
    label: { ...LABEL, color: theme.mutedForeground },
    rule: { ...RULE, backgroundColor: hslWithAlpha(theme.border, 0.7) },
    strongLabel: { ...LABEL, color: theme.foreground },
    strongRule: { ...RULE, backgroundColor: hslWithAlpha(theme.foreground, 0.25) },
  }),
);

const styles = StyleSheet.create({
  divider: {
    alignItems: "center",
    columnGap: 12,
    flexDirection: "row",
    height: DIVIDER_HEIGHT_PX,
    paddingBottom: 4,
    paddingLeft: 16,
    paddingRight: 16,
    paddingTop: 16,
    rowGap: 12,
  },
  gutter: { flexShrink: 0, width: 32 },
  line: {
    ...FILL_ROW,
    alignItems: "center",
    columnGap: 6,
    flexDirection: "row",
    height: 20,
    minWidth: 0,
    rowGap: 6,
  },
});

export interface ChatDividerLineProps {
  label: string;
  strong?: boolean;
  accessibilityLabel?: string;
  testID?: string;
}

export const ChatDividerLine = ({
  label,
  strong = false,
  accessibilityLabel,
  testID,
}: ChatDividerLineProps) => {
  const schemed = SCHEMED[useResolvedScheme()];

  return (
    <View
      accessible={accessibilityLabel !== undefined}
      accessibilityLabel={accessibilityLabel}
      style={styles.divider}
      testID={testID}
    >
      <View style={styles.gutter} />
      <View style={styles.line}>
        <Text lineBreakStrategyIOS="push-out" style={strong ? schemed.strongLabel : schemed.label}>
          {label}
        </Text>
        <View style={strong ? schemed.strongRule : schemed.rule} />
      </View>
    </View>
  );
};

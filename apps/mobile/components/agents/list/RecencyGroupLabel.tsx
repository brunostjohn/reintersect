/** @jsxImportSource react */
import type { RecencyGroup } from "@/components/agents/agentListEntries";
import { m } from "@reintersect/copy/messages";
import { StyleSheet, Text, View } from "react-native";
import { byScheme, ROW_FONT } from "@/components/chat/rows/rowStyles";
import { useResolvedScheme } from "@/hooks/useTheme";

const GROUP_LABELS: Record<RecencyGroup, () => string> = {
  today: m.agents_all_group_today,
  yesterday: m.agents_all_group_yesterday,
  thisWeek: m.agents_all_group_this_week,
  earlier: m.agents_all_group_earlier,
};

export const RECENCY_GROUP_FIRST_HEIGHT = 32;
export const RECENCY_GROUP_LATER_HEIGHT = 44;

const label = { justifyContent: "flex-end", paddingBottom: 6, paddingHorizontal: 12 } as const;

const styles = StyleSheet.create({
  first: { ...label, height: RECENCY_GROUP_FIRST_HEIGHT },
  later: { ...label, height: RECENCY_GROUP_LATER_HEIGHT },
});

const SCHEMED = byScheme((theme) =>
  StyleSheet.create({
    text: {
      ...ROW_FONT,
      color: theme.mutedForeground,
      fontSize: 12,
      fontWeight: "500",
      lineHeight: 16,
    },
  }),
);

export interface RecencyGroupLabelProps {
  group: RecencyGroup;
  first: boolean;
}

export const RecencyGroupLabel = ({ group, first }: RecencyGroupLabelProps) => {
  const scheme = useResolvedScheme();

  return (
    <View testID={`agentRecencyGroup-${group}`} style={first ? styles.first : styles.later}>
      <Text accessibilityRole="header" lineBreakStrategyIOS="push-out" style={SCHEMED[scheme].text}>
        {GROUP_LABELS[group]()}
      </Text>
    </View>
  );
};

/** @jsxImportSource react */
import type { UnreadDotKind } from "@/components/agents/agentConversationMeta";
import type { ThemeScheme } from "@/lib/theme";
import { BRAND, hslWithAlpha } from "@reintersect/ui-react-native/theme";
import { StyleSheet, View } from "react-native";
import { byScheme } from "@/components/chat/rows/rowStyles";

const DOT_SIZE = 6;
const TEAMMATE_RING_ALPHA = 0.8;
const BRAND_300 = "#c2b5fd";

const styles = StyleSheet.create({
  slot: { height: 20, justifyContent: "center", marginLeft: 6 },
});

const dot = { borderRadius: 9999, height: DOT_SIZE, width: DOT_SIZE } as const;

const SCHEMED = byScheme((theme) =>
  StyleSheet.create({
    teammate: {
      ...dot,
      borderColor: hslWithAlpha(theme.foreground, TEAMMATE_RING_ALPHA),
      borderWidth: 1.5,
    },
  }),
);

const YOURS = StyleSheet.create({
  dark: { ...dot, backgroundColor: BRAND_300 },
  light: { ...dot, backgroundColor: BRAND },
});

export interface UnreadMarkProps {
  kind: UnreadDotKind;
  scheme: ThemeScheme;
}

export const UnreadMark = ({ kind, scheme }: UnreadMarkProps) => (
  <View style={styles.slot}>
    <View style={kind === "teammate" ? SCHEMED[scheme].teammate : YOURS[scheme]} />
  </View>
);

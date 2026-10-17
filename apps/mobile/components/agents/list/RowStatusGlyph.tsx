/** @jsxImportSource react */
import type { ConversationType } from "@reintersect/database/browser";
import { m } from "@reintersect/copy/messages";
import { LoaderCircle, TriangleAlert } from "lucide-react-native";
import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { AgentKindIcon } from "@/components/agents/AgentKindChip";
import { Icon } from "@/components/native/Icon";
import { useTheme } from "@/hooks/useTheme";
import { agentKindName } from "@/lib/agents/agentKind";

const GLYPH_SIZE = 14;
const SPIN_MS = 1000;

const INLINE_GAP = 6;
const INLINE_BASELINE_DROP = 2;

const styles = StyleSheet.create({
  inline: {
    height: GLYPH_SIZE,
    transform: [{ translateY: INLINE_BASELINE_DROP }],
    width: GLYPH_SIZE + INLINE_GAP,
  },
  spin: { height: GLYPH_SIZE, width: GLYPH_SIZE },
});

export interface RowStatusGlyphProps {
  kind: ConversationType;
  generating: boolean;
  failed: boolean;
}

export const rowStatusLabel = ({ kind, generating, failed }: RowStatusGlyphProps) => {
  if (generating) return m.agents_row_responding();
  if (failed) return m.agents_status_last_reply_failed();

  return agentKindName(kind);
};

const RespondingSpinner = () => {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const rotation = useSharedValue(0);
  const spin = useAnimatedStyle(() => ({ transform: [{ rotate: `${rotation.get()}deg` }] }));

  useEffect(() => {
    if (reduceMotion) return undefined;

    rotation.set(withRepeat(withTiming(360, { duration: SPIN_MS, easing: Easing.linear }), -1));

    return () => cancelAnimation(rotation);
  }, [reduceMotion, rotation]);

  return (
    <Animated.View style={[styles.spin, spin]}>
      <Icon icon={LoaderCircle} size={GLYPH_SIZE} color={theme.brand} />
    </Animated.View>
  );
};

const StatusGlyph = ({ kind, generating, failed }: RowStatusGlyphProps) => {
  if (generating) return <RespondingSpinner />;
  if (failed) return <Icon icon={TriangleAlert} size={GLYPH_SIZE} tone="destructive" />;

  return <AgentKindIcon kind={kind} size={GLYPH_SIZE} tone="secondary" />;
};

export const RowStatusGlyph = (props: RowStatusGlyphProps) => (
  <View style={styles.inline}>
    <StatusGlyph {...props} />
  </View>
);

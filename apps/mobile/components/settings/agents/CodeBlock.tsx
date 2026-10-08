import { Text } from "@reintersect/ui-react-native";
import { captureException } from "@sentry/react-native";
import * as Clipboard from "expo-clipboard";
import { LinearGradient } from "expo-linear-gradient";
import { Copy } from "lucide-react-native";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { useTheme } from "@/hooks/useTheme";
import { haptics } from "@/lib/haptics";
import { hslWithAlpha } from "@/lib/theme";

const EDGE_FADE_WIDTH = 40;
const END_TOLERANCE = 2;

interface CodeBlockProps {
  value: string;
  copyLabel: string;
  onCopied?: () => void;
  onCopyFailed?: () => void;
  testID?: string;
}

export const CodeBlock = ({ value, copyLabel, onCopied, onCopyFailed, testID }: CodeBlockProps) => {
  const theme = useTheme();
  const [frame, setFrame] = useState({ content: 0, offset: 0, viewport: 0 });
  const clipped = frame.content - frame.viewport - frame.offset > END_TOLERANCE;

  const copy = async () => {
    try {
      await Clipboard.setStringAsync(value);
      haptics.success();
      onCopied?.();
    } catch (error) {
      captureException(error);
      onCopyFailed?.();
    }
  };

  return (
    <View className="gap-2">
      <View className="overflow-hidden rounded-xl bg-muted">
        <ScrollView
          horizontal
          nestedScrollEnabled
          alwaysBounceHorizontal={false}
          showsHorizontalScrollIndicator={false}
          contentContainerClassName="p-3"
          scrollEventThrottle={16}
          onLayout={(event) => {
            const viewport = event.nativeEvent.layout.width;
            setFrame((current) => ({ ...current, viewport }));
          }}
          onContentSizeChange={(content) => setFrame((current) => ({ ...current, content }))}
          onScroll={(event) => {
            const offset = event.nativeEvent.contentOffset.x;
            setFrame((current) => ({ ...current, offset }));
          }}
        >
          <Text testID={testID} selectable className="font-[Menlo] text-footnote">
            {value}
          </Text>
        </ScrollView>
        {clipped ? (
          <LinearGradient
            colors={[hslWithAlpha(theme.muted, 0), hslWithAlpha(theme.muted, 1)]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            pointerEvents="none"
            style={{ bottom: 0, position: "absolute", right: 0, top: 0, width: EDGE_FADE_WIDTH }}
          />
        ) : null}
      </View>
      <Pressable
        onPress={() => void copy()}
        accessibilityRole="button"
        accessibilityLabel={copyLabel}
        hitSlop={8}
        className="flex-row items-center gap-1.5 self-start active:opacity-60"
      >
        <Icon icon={Copy} size={14} tone="secondary" />
        <Text className="font-medium text-foreground text-sm">{copyLabel}</Text>
      </Pressable>
    </View>
  );
};

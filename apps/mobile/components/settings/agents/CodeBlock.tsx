import { Text } from "@reintersect/ui-react-native";
import { captureException } from "@sentry/react-native";
import * as Clipboard from "expo-clipboard";
import { LinearGradient } from "expo-linear-gradient";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { CopyFeedbackIcon } from "@/components/publicLinks/CopyFeedbackIcon";
import { useCopyFeedback } from "@/components/publicLinks/useCopyFeedback";
import { useTheme } from "@/hooks/useTheme";
import { hslWithAlpha } from "@/lib/theme";

const EDGE_FADE_WIDTH = 40;
const END_TOLERANCE = 2;

interface CodeBlockProps {
  value: string;
  copyLabel: string;
  onCopyFailed?: () => void;
  testID?: string;
}

export const CodeBlock = ({ value, copyLabel, onCopyFailed, testID }: CodeBlockProps) => {
  const theme = useTheme();
  const feedback = useCopyFeedback(value);
  const [frame, setFrame] = useState({ content: 0, offset: 0, viewport: 0 });
  const clipped = frame.content - frame.viewport - frame.offset > END_TOLERANCE;

  const write = () =>
    Clipboard.setStringAsync(value).then(
      () => true,
      (error: unknown) => {
        captureException(error);
        onCopyFailed?.();
        return false;
      },
    );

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
        onPress={() => feedback.copy(write)}
        accessibilityRole="button"
        accessibilityLabel={copyLabel}
        hitSlop={8}
        className="flex-row items-center gap-1.5 self-start active:opacity-60"
      >
        <CopyFeedbackIcon copied={feedback.copied} size={14} tone="secondary" />
        <Text className="font-medium text-foreground text-sm">{copyLabel}</Text>
      </Pressable>
    </View>
  );
};

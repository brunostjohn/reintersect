import type { ReactNode } from "react";
import type { TextLayoutEvent, ViewProps } from "react-native";
import { cn, Text } from "@reintersect/ui-react-native";
import { useState } from "react";
import { Text as InlineText, View } from "react-native";

const ZERO_WIDTH_SPACE = String.fromCharCode(0x20_0b);

const DEFAULT_CAP_HEIGHT = 10;

const BASELINE_DROP = 2.25;

export interface InlineBoxProps
  extends Pick<ViewProps, "accessible" | "accessibilityRole" | "accessibilityLabel" | "testID"> {
  readonly className?: string;
  readonly children: ReactNode;
}

export const InlineBox = ({ className, children, ...accessibility }: InlineBoxProps) => {
  const [capHeight, setCapHeight] = useState(DEFAULT_CAP_HEIGHT);

  const onStrutLayout = ({ nativeEvent }: TextLayoutEvent) => {
    const next = nativeEvent.lines[0]?.capHeight;

    if (next !== undefined && next !== capHeight) setCapHeight(next);
  };

  return (
    <>
      <InlineText>{ZERO_WIDTH_SPACE}</InlineText>
      <View
        {...accessibility}
        className={cn("flex-row items-center", className)}
        style={{ height: capHeight + BASELINE_DROP * 2 }}
      >
        <Text className="absolute w-0" onTextLayout={onStrutLayout}>
          {ZERO_WIDTH_SPACE}
        </Text>
        {children}
      </View>
    </>
  );
};

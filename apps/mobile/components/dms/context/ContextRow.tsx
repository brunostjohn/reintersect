import type { ReactNode } from "react";
import type { ContextCircleRef } from "./types";
import { cn, Text } from "@reintersect/ui-react-native";
import { Pressable, View } from "react-native";
import { MachineText } from "@/components/circleChat/machine/MachineText";
import { MACHINE_TITLE_TONE } from "@/components/posts/conversationText";

const TITLE_CLASS = "min-w-0 flex-1 text-[13px] leading-5";
const TITLE_LINES = 2;

export const CONTEXT_LINE_CLASS = "min-w-0 shrink text-muted-foreground text-xs leading-4";

export interface ContextCircleLineProps {
  readonly circle: ContextCircleRef;
  readonly separated?: boolean;
}

export const ContextCircleLine = ({ circle, separated = false }: ContextCircleLineProps) => (
  <Text numberOfLines={1} className={CONTEXT_LINE_CLASS}>
    {separated ? "· " : ""}
    {circle.emoji} {circle.name}
  </Text>
);

export interface ContextRowProps {
  readonly title: string;
  readonly machine?: boolean;
  readonly leading?: ReactNode;
  readonly line?: ReactNode;
  readonly trailing?: string;
  readonly onPress: () => void;
}

export const ContextRow = ({
  title,
  machine = false,
  leading,
  line,
  trailing,
  onPress,
}: ContextRowProps) => (
  <Pressable
    accessibilityRole="link"
    onPress={onPress}
    className="-mx-2 min-h-9 justify-center rounded-md px-2 py-1.5 active:bg-muted/50"
    testID="dmContextRow"
  >
    <View className="min-w-0 flex-row items-start gap-1.5">
      {leading ? <View className="h-5 w-4 items-center justify-center">{leading}</View> : null}
      <View className="min-w-0 flex-1 gap-0.5">
        <View className="min-w-0 flex-row items-start gap-1.5">
          {machine ? (
            <MachineText
              text={title}
              numberOfLines={TITLE_LINES}
              className={cn(TITLE_CLASS, MACHINE_TITLE_TONE)}
            />
          ) : (
            <Text numberOfLines={TITLE_LINES} className={cn(TITLE_CLASS, "text-foreground")}>
              {title}
            </Text>
          )}
          {trailing ? (
            <View className="h-5 justify-center">
              <Text className="text-[11px] text-muted-foreground tabular-nums">{trailing}</Text>
            </View>
          ) : null}
        </View>
        {line ? <View className="min-w-0 flex-row items-center gap-1">{line}</View> : null}
      </View>
    </View>
  </Pressable>
);

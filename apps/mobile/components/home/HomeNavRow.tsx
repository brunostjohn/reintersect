import type { ReactNode } from "react";
import { cn, Text } from "@reintersect/ui-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";

const LEADING_WIDTH = 28;

export interface HomeNavRowProps {
  title: string;
  subtitle?: string;
  leading: ReactNode;
  titleAccessory?: ReactNode;
  trailing?: ReactNode;
  action?: ReactNode;
  muted?: boolean;
  emphasized?: boolean;
  onPress: () => void;
  onPressIn?: () => void;
  testID?: string;
  accessibilityLabel?: string;
}

export const HomeNavRow = ({
  title,
  subtitle,
  leading,
  titleAccessory,
  trailing,
  action,
  muted = false,
  emphasized = false,
  onPress,
  onPressIn,
  testID,
  accessibilityLabel,
}: HomeNavRowProps) => {
  const [pressed, setPressed] = useState(false);

  return (
    <View className={cn("min-h-11 flex-row items-center", pressed && "bg-accent")}>
      <Pressable
        testID={testID}
        onPress={onPress}
        onPressIn={() => {
          setPressed(true);
          onPressIn?.();
        }}
        onPressOut={() => setPressed(false)}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? title}
        className={cn(
          "min-h-11 min-w-0 flex-1 flex-row items-center gap-3 pl-4",
          action === undefined && "pr-4",
        )}
      >
        <View className="items-center justify-center" style={{ width: LEADING_WIDTH }}>
          {leading}
        </View>
        <View className={cn("min-w-0 flex-1", subtitle === undefined ? "py-[11px]" : "py-2")}>
          <View className="min-w-0 flex-row items-center gap-1.5">
            <Text
              numberOfLines={1}
              className={cn(
                "shrink text-body",
                muted ? "text-muted-foreground" : "text-foreground",
                emphasized && "font-semibold",
              )}
            >
              {title}
            </Text>
            {titleAccessory}
          </View>
          {subtitle === undefined ? null : (
            <Text numberOfLines={2} className="text-muted-foreground text-subhead">
              {subtitle}
            </Text>
          )}
        </View>
        {trailing}
      </Pressable>
      {action}
    </View>
  );
};

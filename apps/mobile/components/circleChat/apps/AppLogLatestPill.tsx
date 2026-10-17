import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { ArrowUp } from "lucide-react-native";
import { Pressable, View } from "react-native";
import Animated, { ZoomIn, ZoomOut } from "react-native-reanimated";
import { GlassSurface } from "@/components/GlassButton";
import { Icon } from "@/components/native/Icon";
import { haptics } from "@/lib/haptics";

const PILL_RADIUS = 14;

const TOGGLE_MS = 150;

export interface AppLogLatestPillProps {
  newCount: number;
  away: boolean;
  onPress: () => void;
}

export const AppLogLatestPill = ({ newCount, away, onPress }: AppLogLatestPillProps) => {
  if (newCount === 0 && !away) return null;

  const fresh = newCount > 0;

  return (
    <Animated.View entering={ZoomIn.duration(TOGGLE_MS)} exiting={ZoomOut.duration(TOGGLE_MS)}>
      <Pressable
        testID={fresh ? "appLogNewPill" : "appLogLatestPill"}
        accessibilityRole="button"
        accessibilityLabel={
          fresh
            ? m.circles_apps_log_show_new({ count: newCount })
            : m.circles_apps_log_scroll_to_latest()
        }
        hitSlop={8}
        onPress={() => {
          haptics.select();
          onPress();
        }}
      >
        <GlassSurface radius={PILL_RADIUS}>
          <View className="h-7 flex-row items-center gap-1.5 pr-3 pl-2.5">
            {fresh ? (
              <View className="size-1.5 rounded-full bg-brand-600 dark:bg-brand-300" />
            ) : null}
            <Text className="font-medium font-sans text-muted-foreground text-xs tabular-nums">
              {fresh
                ? m.circles_apps_log_new_count({ count: newCount })
                : m.circles_apps_log_latest()}
            </Text>
            <Icon icon={ArrowUp} size={12} strokeWidth={2.25} />
          </View>
        </GlassSurface>
      </Pressable>
    </Animated.View>
  );
};

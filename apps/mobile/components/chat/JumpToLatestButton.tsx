import { m } from "@reintersect/copy/messages";
import { ChevronDown } from "lucide-react-native";
import { Pressable, View } from "react-native";
import Animated, { ZoomIn, ZoomOut } from "react-native-reanimated";
import { GlassSurface } from "@/components/GlassButton";
import { Icon } from "@/components/native/Icon";
import { TabBarBadge } from "@/components/tabBar/TabItemGlyph";
import { haptics } from "@/lib/haptics";

const BUTTON_RADIUS = 20;
const TOGGLE_MS = 150;
const BADGE_CAP = 99;
const CAPPED_BADGE = "99+";

export const unseenBadge = (count: number) => (count > BADGE_CAP ? CAPPED_BADGE : String(count));

export interface JumpToLatestButtonProps {
  visible: boolean;
  unseen?: number;
  onPress: () => void;
}

export const JumpToLatestButton = ({ visible, unseen = 0, onPress }: JumpToLatestButtonProps) =>
  visible ? (
    <Animated.View entering={ZoomIn.duration(TOGGLE_MS)} exiting={ZoomOut.duration(TOGGLE_MS)}>
      <Pressable
        testID="chatJumpToLatest"
        accessibilityRole="button"
        accessibilityLabel={m.ui_scroll_button_latest()}
        accessibilityValue={
          unseen > 0 ? { text: m.circles_unread_count({ count: unseen }) } : undefined
        }
        onPress={() => {
          haptics.select();
          onPress();
        }}
        hitSlop={4}
      >
        <GlassSurface radius={BUTTON_RADIUS}>
          <View className="size-10 items-center justify-center">
            <Icon icon={ChevronDown} size={20} tone="label" />
          </View>
        </GlassSurface>
        {unseen > 0 ? (
          <View pointerEvents="none" className="absolute -top-1.5 -right-1.5">
            <TabBarBadge label={unseenBadge(unseen)} />
          </View>
        ) : null}
      </Pressable>
    </Animated.View>
  ) : null;

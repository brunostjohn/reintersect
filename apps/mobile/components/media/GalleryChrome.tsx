import type { SharedValue } from "react-native-reanimated";
import type { NativeMenuItem } from "@/components/native/types";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GlassSurface } from "@/components/GlassButton";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import {
  GLASS_CONTROL_SIZE,
  GlassControl,
  GlassIconButton,
  GlassIconGlyph,
  GlassIconPressable,
} from "./GlassIconButton";

const EDGE_GAP = 8;
const SHADOW_CLEARANCE = 24;
const INDICATOR_GAP = 12;
const INDICATOR_HEIGHT = 30;
const CAPSULE_RADIUS = 999;

const styles = StyleSheet.create({
  bottom: { alignItems: "center", left: 0, position: "absolute", right: 0 },
  top: {
    flexDirection: "row",
    justifyContent: "space-between",
    left: 16,
    position: "absolute",
    right: 16,
  },
});

export interface GalleryChromeProps {
  concealed: SharedValue<number>;
  interactive: boolean;
  index: number;
  count: number;
  sharing: boolean;
  menu: ReadonlyArray<NativeMenuItem>;
  onClose: () => void;
  onShare: (() => void) | undefined;
}

export const GalleryChrome = ({
  concealed,
  interactive,
  index,
  count,
  sharing,
  menu,
  onClose,
  onShare,
}: GalleryChromeProps) => {
  const insets = useSafeAreaInsets();
  const topTravel = insets.top + EDGE_GAP + GLASS_CONTROL_SIZE + SHADOW_CLEARANCE;
  const bottomTravel = insets.bottom + INDICATOR_GAP + INDICATOR_HEIGHT + SHADOW_CLEARANCE;
  const topStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -concealed.get() * topTravel }],
  }));
  const bottomStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: concealed.get() * bottomTravel }],
  }));
  const trailing = onShare !== undefined || menu.length > 0;

  return (
    <>
      <Animated.View
        pointerEvents={interactive ? "box-none" : "none"}
        style={[styles.top, { top: insets.top + EDGE_GAP }, topStyle]}
      >
        <GlassIconButton
          icon="x"
          accessibilityLabel={m.mobile_components_imagelightbox_close_image()}
          onPress={onClose}
          testID="galleryClose"
        />
        {trailing ? (
          <GlassControl>
            {onShare === undefined ? null : (
              <GlassIconPressable
                icon="share"
                disabled={sharing}
                accessibilityLabel={m.common_actions_share()}
                onPress={onShare}
                testID="galleryShare"
              />
            )}
            {menu.length === 0 ? null : (
              <NativeDropdown items={menu}>
                <View
                  testID="galleryMore"
                  accessible
                  accessibilityRole="button"
                  accessibilityLabel={m.common_a11y_more_options()}
                >
                  <GlassIconGlyph icon="ellipsis" />
                </View>
              </NativeDropdown>
            )}
          </GlassControl>
        ) : null}
      </Animated.View>
      {count > 1 ? (
        <Animated.View
          pointerEvents="none"
          style={[styles.bottom, { bottom: insets.bottom + INDICATOR_GAP }, bottomStyle]}
        >
          <GlassSurface radius={CAPSULE_RADIUS} className="px-3.5 py-1.5">
            <Text
              accessibilityLabel={m.ui_gallery_position({ current: index + 1, total: count })}
              accessibilityLiveRegion="polite"
              className="font-semibold text-footnote tabular-nums"
            >
              {`${index + 1} / ${count}`}
            </Text>
          </GlassSurface>
        </Animated.View>
      ) : null}
    </>
  );
};

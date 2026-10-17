import { m } from "@reintersect/copy/messages";
import { useRouter } from "expo-router";
import { SquarePen } from "lucide-react-native";
import { Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GlassSurface } from "@/components/GlassButton";
import { Icon } from "@/components/native/Icon";
import { BAR_PARK_OFFSET } from "@/components/tabBar/barMotion";
import { useBarAccessorySuppressed } from "@/components/tabBar/TabBarProvider";
import { WordFitText } from "@/components/WordFitText";
import {
  TAB_BAR_ACCESSORY_GAP,
  TAB_BAR_ACCESSORY_HEIGHT,
  TAB_BAR_GUTTER,
  TAB_BAR_HEIGHT,
  tabBarBottomOffset,
} from "@/lib/tabBar/geometry";

const styles = StyleSheet.create({
  dock: { left: 0, paddingHorizontal: TAB_BAR_GUTTER, position: "absolute", right: 0 },
  suppressed: { transform: [{ translateX: -BAR_PARK_OFFSET }] },
});

export interface CircleComposeAccessoryProps {
  readonly slug: string;
  readonly circleName: string | undefined;
}

export const CircleComposeAccessory = ({ slug, circleName }: CircleComposeAccessoryProps) => {
  const router = useRouter();
  const { bottom: safeBottom } = useSafeAreaInsets();
  const suppressed = useBarAccessorySuppressed();
  const generic = m.mobile_components_circlecomposeaccessory_start_a_conversation();
  const placeholder = circleName
    ? m.mobile_start_conversation_in_circle({ name: circleName })
    : generic;
  const bottom = tabBarBottomOffset(safeBottom) + TAB_BAR_HEIGHT + TAB_BAR_ACCESSORY_GAP;

  return (
    <View
      pointerEvents={suppressed ? "none" : "box-none"}
      accessibilityElementsHidden={suppressed}
      importantForAccessibility={suppressed ? "no-hide-descendants" : "auto"}
      style={[styles.dock, { bottom }, suppressed && styles.suppressed]}
    >
      <GlassSurface radius={TAB_BAR_ACCESSORY_HEIGHT / 2}>
        <Pressable
          testID="circleComposeButton"
          onPress={() => router.push({ params: { circleSlug: slug }, pathname: "/composer" })}
          className="flex-row items-center gap-2.5 px-5 active:opacity-60"
          style={{ height: TAB_BAR_ACCESSORY_HEIGHT }}
          accessibilityRole="button"
          accessibilityLabel={m.common_labels_new_conversation()}
        >
          <Icon icon={SquarePen} size={18} tone="secondary" />
          <WordFitText
            text={placeholder}
            fallback={generic}
            numberOfLines={1}
            containerClassName="min-w-0 shrink"
            className="text-body text-muted-foreground"
          />
        </Pressable>
      </GlassSurface>
    </View>
  );
};

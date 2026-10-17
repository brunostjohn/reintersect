import type { NativeDropdownItem } from "@/components/menus/NativeDropdown";
import type { SelectableCircle } from "@/hooks/useCircleSelection";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { ChevronDown } from "lucide-react-native";
import { useEffect } from "react";
import { useWindowDimensions, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { Icon } from "@/components/native/Icon";
import { Presence } from "@/components/native/Presence";
import { PRESENCE_EASE, PRESENCE_MS } from "@/components/native/presenceMotion";
import { haptics } from "@/lib/haptics";

const HEADER_SIDE_RESERVE = 136;

const circleLabel = ({ emoji, name }: SelectableCircle) => (emoji ? `${emoji} ${name}` : name);

export interface ComposerCircleChipProps {
  readonly circle: SelectableCircle | null;
  readonly circles: readonly SelectableCircle[];
  readonly disabled: boolean;
  readonly onSelect: (circle: SelectableCircle) => void;
}

export const ComposerCircleChip = ({
  circle,
  circles,
  disabled,
  onSelect,
}: ComposerCircleChipProps) => {
  const { width } = useWindowDimensions();

  const items: NativeDropdownItem[] = circles.map((entry) => ({
    checked: entry.slug === circle?.slug,
    disabled,
    label: circleLabel(entry),
    onPress: () => {
      if (disabled) return;
      haptics.select();
      onSelect(entry);
    },
  }));

  return (
    <NativeDropdown items={items} label={m.common_labels_circle()}>
      <View
        testID="composerCircleSelector"
        accessibilityRole="button"
        accessibilityLabel={m.composer_circle_select_label()}
        accessibilityValue={circle ? { text: circle.name } : undefined}
        className="h-9 flex-row items-center gap-1.5 rounded-xl bg-muted/50 px-3"
        style={{ maxWidth: width - HEADER_SIDE_RESERVE }}
      >
        {circle ? (
          <Text className="shrink font-normal text-[15px] text-foreground" numberOfLines={1}>
            {circleLabel(circle)}
          </Text>
        ) : (
          <Text className="shrink text-[15px] text-muted-foreground" numberOfLines={1}>
            {m.composer_circle_select_placeholder()}
          </Text>
        )}
        <Icon icon={ChevronDown} size={14} tone="secondary" />
      </View>
    </NativeDropdown>
  );
};

export interface ComposerCircleNoticeProps {
  readonly hasCircles: boolean;
  readonly circlesSettled: boolean;
  readonly awaitingCircle: boolean;
  readonly hinted: boolean;
}

export const ComposerCircleNotice = ({
  hasCircles,
  circlesSettled,
  awaitingCircle,
  hinted,
}: ComposerCircleNoticeProps) => {
  const visible = !hasCircles || hinted;
  const shown = useSharedValue(visible ? 1 : 0);
  const textStyle = useAnimatedStyle(() => ({ opacity: shown.get() }));
  const reserved = circlesSettled && (!hasCircles || awaitingCircle);
  const copy = hasCircles
    ? m.mobile_composer_pick_circle_hint()
    : m.mobile_composer_composerform_you_aren_t_in_any();

  useEffect(() => {
    shown.set(withTiming(visible ? 1 : 0, { duration: PRESENCE_MS, easing: PRESENCE_EASE }));
  }, [shown, visible]);

  return (
    <Presence value={reserved ? copy : null}>
      {(message) => (
        <Animated.View
          style={textStyle}
          accessibilityElementsHidden={!visible}
          importantForAccessibility={visible ? "auto" : "no-hide-descendants"}
        >
          <Text testID="composerCircleHint" className="px-4 pt-2 text-[13px] text-muted-foreground">
            {message}
          </Text>
        </Animated.View>
      )}
    </Presence>
  );
};

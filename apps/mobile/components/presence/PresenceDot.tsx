import type { MemberPresence } from "@reintersect/effect/schema";
import type { SharedValue } from "react-native-reanimated";
import { useState } from "react";
import Animated, { useAnimatedStyle, useReducedMotion } from "react-native-reanimated";
import { presenceChoiceLabel } from "@/lib/presence/memberStatus";
import { presenceDotGeometry } from "./geometry";
import { PresenceGlyph } from "./PresenceGlyph";

const DOT_FROM_SCALE = 0.6;

type ShownPresence = Exclude<MemberPresence, "offline">;

export interface PresenceDotProps {
  presence: MemberPresence;
  avatarSize: number;
  shown?: SharedValue<number>;
}

export const PresenceDot = ({ presence, avatarSize, shown }: PresenceDotProps) => {
  const reduceMotion = useReducedMotion();
  const offline = presence === "offline";
  const [held, setHeld] = useState<ShownPresence | null>(presence === "offline" ? null : presence);
  const { dotOffset, dotSize } = presenceDotGeometry(avatarSize);

  if (presence !== "offline" && presence !== held) setHeld(presence);

  const dotStyle = useAnimatedStyle(() => {
    const amount = shown === undefined ? Number(!offline) : shown.get();

    return {
      opacity: amount,
      transform: [{ scale: reduceMotion ? 1 : DOT_FROM_SCALE + (1 - DOT_FROM_SCALE) * amount }],
    };
  });

  const glyph = presence === "offline" ? held : presence;

  if (glyph === null) return null;

  return (
    <Animated.View
      accessible={!offline}
      accessibilityElementsHidden={offline}
      importantForAccessibility={offline ? "no-hide-descendants" : "auto"}
      accessibilityRole="image"
      accessibilityLabel={presenceChoiceLabel(glyph)}
      pointerEvents="none"
      style={[
        { position: "absolute", left: dotOffset, top: dotOffset, width: dotSize, height: dotSize },
        dotStyle,
      ]}
    >
      <PresenceGlyph presence={glyph} size={dotSize} />
    </Animated.View>
  );
};

import type { ReactNode } from "react";
import type { SharedValue } from "react-native-reanimated";
import MaskedView from "@react-native-masked-view/masked-view";
import { cn } from "@reintersect/ui-react-native";
import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { PRESENCE_EASE, PRESENCE_FAST_MS } from "@/components/native/presenceMotion";
import { usePresence } from "@/lib/presence/context";
import { presenceCutoutPath, presenceDotGeometry } from "./geometry";
import { PresenceDot } from "./PresenceDot";

const MASK_FILL = "#000";
const FRAME_CLASS = "relative shrink-0";
const FILLER_OVERDRAW = 1;
const PRESENCE_FADE = { duration: PRESENCE_FAST_MS, easing: PRESENCE_EASE };

const styles = StyleSheet.create({ frame: { flexShrink: 0 } });

interface CutoutMaskProps {
  size: number;
  shown: SharedValue<number>;
}

const CutoutMask = ({ size, shown }: CutoutMaskProps) => {
  const { center, cutoutRadius } = presenceDotGeometry(size);
  const radius = cutoutRadius + FILLER_OVERDRAW;
  const fillerStyle = useAnimatedStyle(() => ({ opacity: 1 - shown.get() }));

  return (
    <View cssInterop={false} style={{ height: size, width: size }}>
      <Svg width={size} height={size}>
        <Path d={presenceCutoutPath(size)} fill={MASK_FILL} fillRule="evenodd" />
      </Svg>
      <Animated.View
        style={[
          {
            position: "absolute",
            left: center - radius,
            top: center - radius,
            width: radius * 2,
            height: radius * 2,
            borderRadius: radius,
            backgroundColor: MASK_FILL,
          },
          fillerStyle,
        ]}
      />
    </View>
  );
};

export interface PresenceAvatarFrameProps {
  memberId: string | undefined;
  size: number;
  className?: string;
  children: ReactNode;
}

export const PresenceAvatarFrame = ({
  memberId,
  size,
  className,
  children,
}: PresenceAvatarFrameProps) => {
  const { presence } = usePresence(memberId);
  const online = presence !== "offline";
  const shown = useSharedValue(Number(online));
  const box = { height: size, width: size };
  const frame =
    className === undefined
      ? { cssInterop: false, style: [styles.frame, box] }
      : { className: cn(FRAME_CLASS, className), style: box };

  useEffect(() => {
    shown.set(withTiming(Number(online), PRESENCE_FADE));
  }, [online, shown]);

  return (
    <View {...frame}>
      <MaskedView
        style={StyleSheet.absoluteFill}
        maskElement={<CutoutMask size={size} shown={shown} />}
      >
        {children}
      </MaskedView>
      <PresenceDot presence={presence} avatarSize={size} shown={shown} />
    </View>
  );
};

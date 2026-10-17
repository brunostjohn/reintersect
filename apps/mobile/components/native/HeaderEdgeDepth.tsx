import type { DerivedValue } from "react-native-reanimated";
import type { ScrollEdgeEffectProps } from "@/modules/scroll-edge-effect";
import { StyleSheet } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { CHAT_HEADER_BLUR_DEPTH, CHAT_TOP_EDGE_EFFECT } from "@/components/native/scrollEdge";
import { useSettledHeaderHeight } from "@/hooks/useSettledHeaderHeight";
import { ScrollEdgeEffect } from "@/modules/scroll-edge-effect";

type EdgeStyle = ScrollEdgeEffectProps["effect"];

interface EdgeBandProps {
  readonly top: number;
  readonly effect: EdgeStyle;
  readonly depth: DerivedValue<number> | undefined;
}

const EdgeBand = ({ top, effect, depth }: EdgeBandProps) => {
  const bandStyle = useAnimatedStyle(() => {
    const shown = depth === undefined ? 1 : depth.get();

    return {
      opacity: shown,
      transform: [{ translateY: (shown - 1) * CHAT_HEADER_BLUR_DEPTH }],
    };
  });

  return (
    <Animated.View
      collapsable={false}
      pointerEvents="none"
      style={[
        { position: "absolute", left: 0, right: 0, top, height: CHAT_HEADER_BLUR_DEPTH },
        bandStyle,
      ]}
    >
      <ScrollEdgeEffect
        edge="top"
        effect={effect}
        floating
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
      />
    </Animated.View>
  );
};

const UnderHeaderBand = ({ effect, depth }: Omit<EdgeBandProps, "top">) => {
  const headerHeight = useSettledHeaderHeight();

  return <EdgeBand top={headerHeight} effect={effect} depth={depth} />;
};

export interface HeaderEdgeDepthProps {
  readonly top?: number;
  readonly effect?: EdgeStyle;
  readonly depth?: DerivedValue<number>;
}

export const HeaderEdgeDepth = ({
  top,
  effect = CHAT_TOP_EDGE_EFFECT,
  depth,
}: HeaderEdgeDepthProps) =>
  top === undefined ? (
    <UnderHeaderBand effect={effect} depth={depth} />
  ) : (
    <EdgeBand top={top} effect={effect} depth={depth} />
  );

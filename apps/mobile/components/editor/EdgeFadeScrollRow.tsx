import type { ReactNode } from "react";
import type { NativeScrollEvent, NativeSyntheticEvent } from "react-native";
import MaskedView from "@react-native-masked-view/masked-view";
import { LinearGradient } from "expo-linear-gradient";
import { useState } from "react";
import { ScrollView, StyleSheet } from "react-native";

const FADE_WIDTH = 48;
const EDGE_SLOP = 1;
const OPAQUE = "#000";
const CLEAR = "transparent";

interface ScrollMetrics {
  offset: number;
  content: number;
  viewport: number;
}

export interface EdgeFadeScrollRowProps {
  readonly contentContainerClassName?: string;
  readonly children: ReactNode;
}

export const EdgeFadeScrollRow = ({
  contentContainerClassName,
  children,
}: EdgeFadeScrollRowProps) => {
  const [metrics, setMetrics] = useState<ScrollMetrics>({ content: 0, offset: 0, viewport: 0 });
  const fadeShare = metrics.viewport > 0 ? Math.min(FADE_WIDTH / metrics.viewport, 0.25) : 0;
  const fadeStart = metrics.offset > EDGE_SLOP;
  const fadeEnd = metrics.offset + metrics.viewport < metrics.content - EDGE_SLOP;

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    setMetrics({
      content: contentSize.width,
      offset: contentOffset.x,
      viewport: layoutMeasurement.width,
    });
  };

  return (
    <MaskedView
      maskElement={
        <LinearGradient
          colors={[fadeStart ? CLEAR : OPAQUE, OPAQUE, OPAQUE, fadeEnd ? CLEAR : OPAQUE]}
          locations={[0, fadeShare, 1 - fadeShare, 1]}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={StyleSheet.absoluteFill}
        />
      }
    >
      <ScrollView
        horizontal
        keyboardShouldPersistTaps="always"
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={32}
        onScroll={onScroll}
        onLayout={(event) => {
          const viewport = event.nativeEvent.layout.width;
          setMetrics((current) => ({ ...current, viewport }));
        }}
        onContentSizeChange={(content) => setMetrics((current) => ({ ...current, content }))}
        contentContainerClassName={contentContainerClassName}
      >
        {children}
      </ScrollView>
    </MaskedView>
  );
};

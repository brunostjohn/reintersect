import type { LayoutRectangle, NativeScrollEvent, NativeSyntheticEvent } from "react-native";
import type { ConversationPanel } from "./types";
import MaskedView from "@react-native-masked-view/masked-view";
import { m } from "@reintersect/copy/messages";
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useRef, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { PanelTabChip } from "./PanelTabChip";

const FADE_WIDTH = 24;
const EDGE_MARGIN = 24;
const EDGE_SLOP = 1;
const OPAQUE = "#000";
const CLEAR = "transparent";

interface StripMetrics {
  offset: number;
  content: number;
  viewport: number;
}

interface PanelTabStripProps {
  panel: ConversationPanel;
}

export const PanelTabStrip = ({ panel }: PanelTabStripProps) => {
  const scroller = useRef<ScrollView>(null);
  const frames = useRef(new Map<string, LayoutRectangle>());
  const [metrics, setMetrics] = useState<StripMetrics>({ content: 0, offset: 0, viewport: 0 });
  const fadeShare = metrics.viewport > 0 ? Math.min(FADE_WIDTH / metrics.viewport, 0.25) : 0;
  const fadeStart = metrics.offset > EDGE_SLOP;
  const fadeEnd = metrics.offset + metrics.viewport < metrics.content - EDGE_SLOP;
  const { activeTabId } = panel;

  const reveal = (id: string | undefined) => {
    const frame = id === undefined ? undefined : frames.current.get(id);

    if (frame === undefined || metrics.viewport === 0) return;

    const start = frame.x - EDGE_MARGIN;
    const end = frame.x + frame.width + EDGE_MARGIN - metrics.viewport;

    if (start < metrics.offset) scroller.current?.scrollTo({ x: Math.max(0, start) });
    else if (end > metrics.offset) scroller.current?.scrollTo({ x: end });
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: reveal reads the latest frames when the active tab or the strip width changes
  useEffect(() => reveal(activeTabId), [activeTabId, metrics.content, metrics.viewport]);

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;

    setMetrics({
      content: contentSize.width,
      offset: contentOffset.x,
      viewport: layoutMeasurement.width,
    });
  };

  return (
    <View className="h-12 justify-center border-foreground/10 border-b">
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
          ref={scroller}
          horizontal
          accessibilityRole="tablist"
          accessibilityLabel={m.agents_panel_tabs_label()}
          showsHorizontalScrollIndicator={false}
          scrollEventThrottle={32}
          onScroll={onScroll}
          onLayout={(event) => {
            const viewport = event.nativeEvent.layout.width;

            setMetrics((current) => ({ ...current, viewport }));
          }}
          onContentSizeChange={(content) => setMetrics((current) => ({ ...current, content }))}
          contentContainerClassName="items-center gap-1 px-2"
        >
          {panel.tabs.map((tab) => (
            <View
              key={tab.id}
              onLayout={(event) => frames.current.set(tab.id, event.nativeEvent.layout)}
            >
              <PanelTabChip tab={tab} panel={panel} />
            </View>
          ))}
        </ScrollView>
      </MaskedView>
    </View>
  );
};

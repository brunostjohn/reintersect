import type { RefObject } from "react";
import type { TrackFrame } from "./TrayVideoMarkers";
import { formatVideoTimestamp } from "@reintersect/effect/schema/videoMoments";
import { Text } from "@reintersect/ui-react-native";
import { Number as Num } from "effect";
import { useState } from "react";
import { View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { guardMenuPress } from "@/components/menus/menuPressGuard";

const PAN_ACTIVATE_PX = 4;
const PAN_FAIL_Y_PX = 12;
const THUMB_SIZE = 12;

export interface TrayVideoScrubberProps {
  currentTimeMs: number;
  durationMs: number;
  scrubMs: number | null;
  trackRef: RefObject<View | null>;
  onScrub: (timeMs: number | null) => void;
  onSeek: (timeMs: number) => void;
  onTrackLayout: (track: TrackFrame) => void;
}

export const TrayVideoScrubber = ({
  currentTimeMs,
  durationMs,
  scrubMs,
  trackRef,
  onScrub,
  onSeek,
  onTrackLayout,
}: TrayVideoScrubberProps) => {
  const [trackWidth, setTrackWidth] = useState(0);
  const shownMs = scrubMs ?? currentTimeMs;
  const fraction = durationMs > 0 ? Num.clamp(shownMs / durationMs, { minimum: 0, maximum: 1 }) : 0;

  const timeAt = (x: number) =>
    trackWidth > 0 ? Num.clamp(x / trackWidth, { minimum: 0, maximum: 1 }) * durationMs : 0;

  const commit = (x: number) => {
    onSeek(Math.round(timeAt(x)));
    onScrub(null);
  };

  const pan = Gesture.Pan()
    .runOnJS(true)
    .activeOffsetX([-PAN_ACTIVATE_PX, PAN_ACTIVATE_PX])
    .failOffsetY([-PAN_FAIL_Y_PX, PAN_FAIL_Y_PX])
    .onStart(({ x }) => onScrub(timeAt(x)))
    .onUpdate(({ x }) => onScrub(timeAt(x)))
    .onEnd(({ x }) => guardMenuPress(commit)(x))
    .onFinalize(() => onScrub(null));
  const tap = Gesture.Tap()
    .runOnJS(true)
    .onEnd(({ x }) => guardMenuPress(commit)(x));

  return (
    <View className="h-10 flex-row items-center">
      <Text className="px-1.5 text-[12px] text-foreground tabular-nums">
        {formatVideoTimestamp(shownMs)}
      </Text>
      <GestureDetector gesture={Gesture.Race(pan, tap)}>
        <View
          ref={trackRef}
          className="h-10 min-w-0 flex-1 justify-center"
          onLayout={({ nativeEvent: { layout } }) => {
            setTrackWidth(layout.width);
            onTrackLayout({ x: layout.x, width: layout.width });
          }}
        >
          <View className="h-[3px] overflow-hidden rounded-full bg-foreground/20">
            <View className="h-full bg-foreground" style={{ width: `${fraction * 100}%` }} />
          </View>
          <View
            pointerEvents="none"
            className="absolute rounded-full bg-foreground"
            style={{
              height: THUMB_SIZE,
              left: fraction * trackWidth - THUMB_SIZE / 2,
              width: THUMB_SIZE,
            }}
          />
        </View>
      </GestureDetector>
      <Text className="px-1.5 text-[12px] text-foreground tabular-nums">
        {formatVideoTimestamp(durationMs)}
      </Text>
    </View>
  );
};

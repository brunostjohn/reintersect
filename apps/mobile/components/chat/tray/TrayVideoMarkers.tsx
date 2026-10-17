import type { MomentReaction } from "./useTrayMomentReactions";
import type { VideoMarkerCluster } from "./videoMarkers";
import { m } from "@reintersect/copy/messages";
import { formatVideoTimestamp } from "@reintersect/effect/schema/videoMoments";
import { Text } from "@reintersect/ui-react-native";
import { Pressable, View } from "react-native";
import { guardMenuPress } from "@/components/menus/menuPressGuard";
import { MomentEmoji } from "./MomentEmoji";
import { clusterMarkers } from "./videoMarkers";

const MARKER_EMOJI_SIZE = 13;
const MARKER_HIT_SLOP = 10;
const STACK_OVERLAP = -5;

export interface TrackFrame {
  readonly x: number;
  readonly width: number;
}

export interface TrayVideoMarkersProps {
  markers: ReadonlyArray<MomentReaction>;
  durationMs: number;
  track: TrackFrame;
  bottom: number;
  onSelect: (cluster: VideoMarkerCluster<MomentReaction>) => void;
}

export const TrayVideoMarkers = ({
  markers,
  durationMs,
  track,
  bottom,
  onSelect,
}: TrayVideoMarkersProps) => {
  const clusters = clusterMarkers({ markers, durationMs, trackWidthPx: track.width });

  return (
    <View
      pointerEvents="box-none"
      className="absolute"
      style={{ bottom, left: track.x, width: track.width }}
    >
      {clusters.map((cluster) => (
        <View
          key={cluster.key}
          pointerEvents="box-none"
          className="absolute bottom-0 w-0 items-center"
          style={{ left: `${cluster.leftPct}%` }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={m.video_moment_chip_play_video({
              time: formatVideoTimestamp(cluster.timeMs),
            })}
            hitSlop={MARKER_HIT_SLOP}
            onPress={guardMenuPress(() => onSelect(cluster))}
            className="h-[22px] flex-row items-center rounded-full border border-muted-foreground/15 bg-muted/90 px-1.5 active:opacity-70"
          >
            {cluster.stacked.map((row, index) => (
              <View
                key={row.emoji}
                className="size-[18px] items-center justify-center rounded-full"
                style={{ marginLeft: index > 0 ? STACK_OVERLAP : 0 }}
              >
                <MomentEmoji emoji={row.emoji} size={MARKER_EMOJI_SIZE} />
              </View>
            ))}
            {cluster.overflow > 0 ? (
              <Text className="pl-0.5 font-medium text-[11px] text-muted-foreground tabular-nums">
                {m.circle_chat_stream_album_overflow({ count: cluster.overflow })}
              </Text>
            ) : null}
          </Pressable>
          {cluster.own ? (
            <View className="absolute -bottom-[5px] size-1 rounded-full bg-foreground/70" />
          ) : null}
        </View>
      ))}
    </View>
  );
};

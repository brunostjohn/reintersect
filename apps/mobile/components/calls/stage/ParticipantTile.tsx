import type { StyleProp, ViewStyle } from "react-native";
import type { CallParticipantView } from "@/components/calls/stage/types";
import { VideoTrack } from "@livekit/react-native";
import { m } from "@reintersect/copy/messages";
import { Text, THEME } from "@reintersect/ui-react-native";
import { MicOff, WifiOff } from "lucide-react-native";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, withTiming } from "react-native-reanimated";
import { CallFace } from "@/components/calls/CallFaces";
import { Icon } from "@/components/native/Icon";

export type TileSize = "grid" | "strip";

const AVATAR_SIZE: Record<TileSize, number> = { grid: 88, strip: 40 };

const TILE_RADIUS = 20;
const RING_WIDTH = 3;
const RING_FADE_MS = 150;
const BADGE_ICON_SIZE = 12;
const WHITE = "#FFFFFF";
const WARNING = "#FFD60A";

const styles = StyleSheet.create({
  ring: { borderColor: THEME.dark.primary, borderRadius: TILE_RADIUS, borderWidth: RING_WIDTH },
  tile: { backgroundColor: THEME.dark.cell, borderRadius: TILE_RADIUS, overflow: "hidden" },
});

const SpeakerRing = ({ active }: { active: boolean }) => {
  const reduceMotion = useReducedMotion();
  const fade = useAnimatedStyle(() => ({
    opacity: withTiming(active ? 1 : 0, { duration: reduceMotion ? 0 : RING_FADE_MS }),
  }));

  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.ring, fade]} />
  );
};

export interface ParticipantTileProps {
  participant: CallParticipantView;
  name: string;
  mirror: boolean;
  size: TileSize;
  style?: StyleProp<ViewStyle>;
}

export const ParticipantTile = ({
  participant,
  name,
  mirror,
  size,
  style,
}: ParticipantTileProps) => {
  const weak = participant.quality === "poor" || participant.quality === "lost";

  return (
    <View style={[styles.tile, style]}>
      {participant.camera ? (
        <VideoTrack
          trackRef={participant.camera}
          objectFit="cover"
          mirror={mirror}
          style={StyleSheet.absoluteFill}
        />
      ) : (
        <View className="flex-1 items-center justify-center">
          <CallFace
            person={{
              id: participant.identity,
              identity: participant.identity,
              kind: participant.kind,
              memberId: participant.memberId,
              name,
            }}
            size={AVATAR_SIZE[size]}
          />
        </View>
      )}

      <SpeakerRing active={participant.isSpeaking} />

      <View className="absolute bottom-2 left-2 max-w-[90%] flex-row items-center gap-1 rounded-full bg-black/55 px-2 py-0.5">
        {participant.micEnabled ? null : (
          <View accessible accessibilityLabel={m.calls_stage_tile_muted()}>
            <Icon icon={MicOff} size={BADGE_ICON_SIZE} color={WHITE} />
          </View>
        )}
        <Text className="shrink font-medium text-caption1 text-white" numberOfLines={1}>
          {name}
        </Text>
        {participant.isLocal ? (
          <Text className="text-caption1 text-white/60">{m.common_labels_you()}</Text>
        ) : null}
        {weak ? (
          <View
            accessible
            accessibilityLabel={
              participant.quality === "lost"
                ? m.calls_stage_tile_connection_lost()
                : m.calls_stage_tile_connection_poor()
            }
          >
            <Icon icon={WifiOff} size={BADGE_ICON_SIZE} color={WARNING} />
          </View>
        ) : null}
      </View>
    </View>
  );
};

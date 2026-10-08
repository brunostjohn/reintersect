import type { MediaStream } from "@livekit/react-native-webrtc";
import type { CallPerson } from "@/components/calls/types";
import { RTCView } from "@livekit/react-native-webrtc";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Array } from "effect";
import { VideoOff } from "lucide-react-native";
import { StyleSheet, View } from "react-native";
import { CallFace } from "@/components/calls/CallFaces";
import { Icon } from "@/components/native/Icon";

const EMOJI_SIZE = 88;
const EMOJI_OPACITY = 0.6;
const TILE_AVATAR_SIZE = 72;
const TITLE_MAX_WIDTH = 300;

const columnsFor = (count: number) => {
  if (count <= 3) return 1;
  if (count <= 8) return 2;

  return 3;
};

const CameraOff = () => (
  <View className="flex-row items-center gap-1.5">
    <Icon icon={VideoOff} size={16} tone="secondary" />
    <Text className="text-[13px] text-muted-foreground">{m.calls_doorway_camera_off()}</Text>
  </View>
);

interface RoomTilesProps {
  people: readonly CallPerson[];
}

const RoomTiles = ({ people }: RoomTilesProps) => {
  const rows = Array.chunksOf(people, columnsFor(people.length));

  return (
    <View className="flex-1 gap-3 opacity-45">
      {rows.map((row) => (
        <View key={row.map(({ id }) => id).join()} className="min-h-0 flex-1 flex-row gap-3">
          {row.map((person) => (
            <View
              key={person.id}
              className="flex-1 items-center justify-center overflow-hidden rounded-xl border border-border/70 bg-muted/50"
              style={{ borderCurve: "continuous" }}
            >
              <CallFace person={person} size={TILE_AVATAR_SIZE} />
              <View className="absolute bottom-2 left-2 max-w-[90%] rounded-full bg-background/70 px-2 py-0.5">
                <Text numberOfLines={1} className="font-medium text-[11px] text-foreground">
                  {person.name}
                </Text>
              </View>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
};

export interface DoorwayBackdropProps {
  people: readonly CallPerson[];
  emoji: string;
  title: string;
  subtitle: string | null;
  stream: MediaStream | null;
  media: boolean;
  cameraOff: boolean;
  top: number;
  bottom: number;
}

export const DoorwayBackdrop = ({
  people,
  emoji,
  title,
  subtitle,
  stream,
  media,
  cameraOff: showCameraOff,
  top,
  bottom,
}: DoorwayBackdropProps) => {
  if (stream !== null) {
    return (
      <RTCView
        streamURL={stream.toURL()}
        mirror
        objectFit="cover"
        style={StyleSheet.absoluteFill}
      />
    );
  }

  const cameraOff = showCameraOff ? <CameraOff /> : null;

  return (
    <View
      pointerEvents="none"
      className={media ? "absolute inset-0 bg-muted/40" : "absolute inset-0"}
      style={{ paddingBottom: bottom, paddingTop: top }}
    >
      {people.length > 0 ? (
        <View className="flex-1 px-3">
          <RoomTiles people={people} />
          <View className="absolute inset-0 items-center justify-center">{cameraOff}</View>
        </View>
      ) : (
        <View className="flex-1 items-center justify-center gap-4 px-8">
          {emoji === "" ? null : (
            <Text
              accessibilityElementsHidden
              style={{
                fontSize: EMOJI_SIZE,
                lineHeight: EMOJI_SIZE * 1.15,
                opacity: EMOJI_OPACITY,
              }}
            >
              {emoji}
            </Text>
          )}
          <Text
            className="text-center font-semibold text-[30px] text-muted-foreground/60 leading-[36px] tracking-tight"
            style={{ maxWidth: TITLE_MAX_WIDTH }}
          >
            {title}
          </Text>
          {subtitle === null ? null : (
            <Text className="text-center text-[14px] text-muted-foreground">{subtitle}</Text>
          )}
          {cameraOff}
        </View>
      )}
    </View>
  );
};

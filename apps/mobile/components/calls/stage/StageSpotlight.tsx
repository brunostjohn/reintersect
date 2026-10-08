import type {
  CallParticipantView,
  CallScreenShare,
  CameraFacing,
} from "@/components/calls/stage/types";
import { VideoTrack } from "@livekit/react-native";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { MonitorUp } from "lucide-react-native";
import { ScrollView, StyleSheet, View } from "react-native";
import { ParticipantTile } from "@/components/calls/stage/ParticipantTile";
import { displayName } from "@/components/calls/stage/participantView";
import { Icon } from "@/components/native/Icon";

const STRIP_TILE = { height: 128, width: 96 };
const STRIP_GAP = 6;

export interface StageSpotlightProps {
  participants: readonly CallParticipantView[];
  screenShare: CallScreenShare;
  names: ReadonlyMap<string, string>;
  facing: CameraFacing;
}

export const StageSpotlight = ({
  participants,
  screenShare,
  names,
  facing,
}: StageSpotlightProps) => {
  const presenter = participants.find(({ identity }) => identity === screenShare.identity);
  const label = presenter?.isLocal
    ? m.calls_stage_presenting_self()
    : m.calls_stage_presenting_other({
        name:
          presenter === undefined
            ? m.calls_stage_presenter_fallback_name()
            : displayName(presenter, names),
      });

  return (
    <View className="flex-1 gap-2">
      <View className="flex-1 overflow-hidden rounded-[20px] bg-black">
        <VideoTrack
          trackRef={screenShare.track}
          objectFit="contain"
          style={StyleSheet.absoluteFill}
        />
        <View className="absolute bottom-2 left-2 max-w-[90%] flex-row items-center gap-1.5 rounded-full bg-black/55 px-2 py-0.5">
          <Icon icon={MonitorUp} size={12} color="#FFFFFF" />
          <Text className="shrink font-medium text-caption1 text-white" numberOfLines={1}>
            {label}
          </Text>
        </View>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        className="shrink-0 grow-0"
        contentContainerStyle={{ columnGap: STRIP_GAP }}
      >
        {participants.map((participant) => (
          <ParticipantTile
            key={participant.identity}
            participant={participant}
            name={displayName(participant, names)}
            mirror={participant.isLocal && facing === "user"}
            size="strip"
            style={STRIP_TILE}
          />
        ))}
      </ScrollView>
    </View>
  );
};

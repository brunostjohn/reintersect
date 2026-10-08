import type { CallParticipantView } from "@/components/calls/stage/types";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Mic, MicOff, Video, VideoOff } from "lucide-react-native";
import { ScrollView, View } from "react-native";
import { CallFace } from "@/components/calls/CallFaces";
import { displayName } from "@/components/calls/stage/participantView";
import { GlassSheet } from "@/components/native/GlassSheet";
import { Icon } from "@/components/native/Icon";
import { ListRow } from "@/components/native/ListRow";

const FACE_SIZE = 32;
const STATE_ICON_SIZE = 16;

const labelsFor = (participant: CallParticipantView, presenterIdentity: string | null) =>
  [
    participant.isLocal ? m.common_labels_you() : null,
    participant.kind === "guest" ? m.calls_panel_people_guest() : null,
    participant.identity === presenterIdentity ? m.calls_panel_people_presenting() : null,
  ].filter((label) => label !== null);

const MediaState = ({ participant }: { participant: CallParticipantView }) => (
  <View className="flex-row items-center gap-3">
    <View
      accessible
      accessibilityLabel={
        participant.micEnabled ? m.calls_panel_people_mic_on() : m.calls_panel_people_mic_off()
      }
    >
      <Icon icon={participant.micEnabled ? Mic : MicOff} size={STATE_ICON_SIZE} />
    </View>
    <View
      accessible
      accessibilityLabel={
        participant.camera === null
          ? m.calls_panel_people_camera_off()
          : m.calls_panel_people_camera_on()
      }
    >
      <Icon icon={participant.camera === null ? VideoOff : Video} size={STATE_ICON_SIZE} />
    </View>
  </View>
);

export interface PeopleSheetProps {
  open: boolean;
  participants: readonly CallParticipantView[];
  names: ReadonlyMap<string, string>;
  presenterIdentity: string | null;
  onClose: () => void;
}

export const PeopleSheet = ({
  open,
  participants,
  names,
  presenterIdentity,
  onClose,
}: PeopleSheetProps) => (
  <GlassSheet open={open} onClose={onClose} detents={["medium", "large"]} testID="callPeopleSheet">
    <ScrollView>
      <Text accessibilityRole="header" className="px-4 pb-1 font-semibold text-headline">
        {m.calls_panel_people_label()}
      </Text>
      {participants.length === 0 ? (
        <Text className="px-4 pt-2 text-[15px] text-muted-foreground leading-5">
          {m.calls_panel_people_empty()}
        </Text>
      ) : (
        participants.map((participant) => {
          const name = displayName(participant, names);
          const labels = labelsFor(participant, presenterIdentity);

          return (
            <ListRow
              key={participant.identity}
              title={name}
              subtitle={labels.length > 0 ? labels.join(" · ") : undefined}
              leading={
                <CallFace
                  person={{ id: participant.identity, memberId: participant.memberId, name }}
                  size={FACE_SIZE}
                />
              }
              leadingWidth={FACE_SIZE}
              size="regular"
              trailing={<MediaState participant={participant} />}
            />
          );
        })
      )}
    </ScrollView>
  </GlassSheet>
);

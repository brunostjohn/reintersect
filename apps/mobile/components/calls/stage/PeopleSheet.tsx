import type { AvatarUser } from "@/components/AvatarWrapper";
import type { CallParticipantView } from "@/components/calls/stage/types";
import type { CallNoun } from "@/components/calls/types";
import { LegendList } from "@legendapp/list/react-native";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Mic, MicOff, Video, VideoOff } from "lucide-react-native";
import { useMemo } from "react";
import { View } from "react-native";
import { CallFace } from "@/components/calls/CallFaces";
import { displayName } from "@/components/calls/stage/participantView";
import { GlassSheet } from "@/components/native/GlassSheet";
import { Icon } from "@/components/native/Icon";
import { ListRow } from "@/components/native/ListRow";

const FACE_SIZE = 32;
const STATE_ICON_SIZE = 16;
const PEOPLE_DETENTS = ["medium", "large"] as const;
const ROW_ESTIMATE = 52;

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
  noun: CallNoun;
  open: boolean;
  participants: readonly CallParticipantView[];
  names: ReadonlyMap<string, string>;
  users: ReadonlyMap<string, AvatarUser>;
  presenterIdentity: string | null;
  onClose: () => void;
}

export const PeopleSheet = ({
  noun,
  open,
  participants,
  names,
  users,
  presenterIdentity,
  onClose,
}: PeopleSheetProps) => {
  const rowInputs = useMemo(
    () => ({ names, users, presenterIdentity }),
    [names, users, presenterIdentity],
  );

  return (
    <GlassSheet open={open} onClose={onClose} detents={PEOPLE_DETENTS} testID="callPeopleSheet">
      <LegendList
        data={participants}
        extraData={rowInputs}
        keyExtractor={(participant) => participant.identity}
        estimatedItemSize={ROW_ESTIMATE}
        recycleItems
        ListHeaderComponent={
          <Text accessibilityRole="header" className="px-4 pb-1 font-semibold text-headline">
            {m.calls_panel_people_label({ noun })}
          </Text>
        }
        ListEmptyComponent={
          <Text className="px-4 pt-2 text-[15px] text-muted-foreground leading-5">
            {m.calls_panel_people_empty()}
          </Text>
        }
        renderItem={({ item: participant }) => {
          const name = displayName(participant, names);
          const labels = labelsFor(participant, presenterIdentity);

          return (
            <ListRow
              title={name}
              subtitle={labels.length > 0 ? labels.join(" · ") : undefined}
              leading={
                <CallFace
                  person={{
                    id: participant.identity,
                    memberId: participant.memberId,
                    name,
                    user: participant.memberId === null ? null : users.get(participant.memberId),
                  }}
                  size={FACE_SIZE}
                />
              }
              leadingWidth={FACE_SIZE}
              size="regular"
              trailing={<MediaState participant={participant} />}
            />
          );
        }}
      />
    </GlassSheet>
  );
};

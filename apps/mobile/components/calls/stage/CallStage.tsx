import type { AvatarUser } from "@/components/AvatarWrapper";
import type { LiveCallSnapshot } from "@/components/calls/stage/types";
import type { CallNoun } from "@/components/calls/types";
import { m } from "@reintersect/copy/messages";
import { useState } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ControlBar } from "@/components/calls/stage/ControlBar";
import { endControl, isLastMember } from "@/components/calls/stage/endControl";
import { PeopleSheet } from "@/components/calls/stage/PeopleSheet";
import { screenShareOf, stageOrder } from "@/components/calls/stage/participantView";
import { StageGrid } from "@/components/calls/stage/StageGrid";
import { StageSpotlight } from "@/components/calls/stage/StageSpotlight";
import { StatusStrip } from "@/components/calls/stage/StatusStrip";
import { confirmDestructive } from "@/lib/confirm";

const BOTTOM_PADDING = 8;

export interface CallStageProps {
  noun: CallNoun;
  title: string;
  circleEmoji: string;
  snapshot: LiveCallSnapshot;
  names: ReadonlyMap<string, string>;
  users: ReadonlyMap<string, AvatarUser>;
  offRecordLine: string | null;
  canEnd: boolean;
  onToggleMic: () => void;
  onToggleCamera: () => void;
  onFlipCamera: () => void;
  onLeave: () => void;
  onEnd: (lastMember: boolean) => void;
  onRejoin: () => void;
  onPeopleOpened: () => void;
}

export const CallStage = ({
  noun,
  title,
  circleEmoji,
  snapshot,
  names,
  users,
  offRecordLine,
  canEnd,
  onToggleMic,
  onToggleCamera,
  onFlipCamera,
  onLeave,
  onEnd,
  onRejoin,
  onPeopleOpened,
}: CallStageProps) => {
  const insets = useSafeAreaInsets();
  const [peopleOpen, setPeopleOpen] = useState(false);
  const { participants, facing, phase } = snapshot;
  const live = phase === "connected" || phase === "reconnecting";
  const ordered = stageOrder(participants);
  const screenShare = screenShareOf(participants);
  const end = endControl({ participants, canEnd, live });

  const requestEnd = () => {
    const lastMember = isLastMember(participants);

    if (end.alone) {
      onEnd(lastMember);
      return;
    }

    confirmDestructive({
      title: m.calls_stage_end_dialog_title({ noun }),
      message: m.calls_stage_end_dialog_description(),
      confirmLabel: m.calls_stage_end_for_everyone(),
      onConfirm: () => onEnd(lastMember),
    });
  };

  return (
    <View
      className="flex-1 bg-black"
      style={{ paddingBottom: insets.bottom + BOTTOM_PADDING, paddingTop: insets.top }}
    >
      <StatusStrip
        noun={noun}
        title={title}
        circleEmoji={circleEmoji}
        snapshot={snapshot}
        offRecordLine={offRecordLine}
        onRejoin={onRejoin}
      />

      <View className="flex-1 px-1.5">
        {screenShare === null ? (
          <StageGrid participants={ordered} names={names} facing={facing} />
        ) : (
          <StageSpotlight
            participants={ordered}
            screenShare={screenShare}
            names={names}
            facing={facing}
          />
        )}
      </View>

      <View className="pt-3">
        <ControlBar
          noun={noun}
          local={participants.find(({ isLocal }) => isLocal)}
          live={live}
          end={end}
          onToggleMic={onToggleMic}
          onToggleCamera={onToggleCamera}
          onFlipCamera={onFlipCamera}
          onOpenPeople={() => {
            setPeopleOpen(true);
            onPeopleOpened();
          }}
          onLeave={onLeave}
          onEnd={requestEnd}
        />
      </View>

      <PeopleSheet
        noun={noun}
        open={peopleOpen}
        participants={ordered}
        names={names}
        users={users}
        presenterIdentity={screenShare?.identity ?? null}
        onClose={() => setPeopleOpen(false)}
      />
    </View>
  );
};

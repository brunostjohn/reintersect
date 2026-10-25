import type { DmCall, DmCallEntry, DmCallPartner } from "./types";
import { m } from "@reintersect/copy/messages";
import { useNavigation } from "expo-router";
import { useLayoutEffect } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CallStage } from "@/components/calls/stage/CallStage";
import { Doorway } from "@/components/calls/stage/Doorway";
import { offRecordLine } from "@/components/calls/stage/stageText";
import { useLiveCallData } from "@/components/calls/stage/useLiveCallData";
import { captureMobileEvent } from "@/lib/analytics";
import { useMyMemberId } from "@/lib/member";
import { isCallClosed, isRingingOut } from "./dmCallState";
import { OFF_RECORD_MENU_SIZE, OffRecordMenu } from "./OffRecordMenu";
import { PulsingText } from "./PulsingText";
import { useDmLiveCall } from "./useDmLiveCall";
import { useOffRecordToggle } from "./useOffRecordToggle";

const STRIP_HEIGHT = 48;
const NOTICE_HEIGHT = 38;
const MENU_INSET = 12;

export interface DmCallRoomProps {
  call: DmCall;
  partner: DmCallPartner;
  entry: DmCallEntry;
}

export const DmCallRoom = ({ call, partner, entry }: DmCallRoomProps) => {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const memberId = useMyMemberId();
  const data = useLiveCallData(call.id);
  const closed = isCallClosed(call);
  const session = useDmLiveCall({
    callId: call.id,
    partnerMemberId: partner.memberId,
    entry,
    enterable: !closed,
    scheduled: call.scheduledFor !== null,
  });
  const offRecord = useOffRecordToggle({ callId: call.id, off: call.offRecordSince !== null });
  const title = m.calls_dm_title({ name: partner.name });
  const ringing = isRingingOut({
    call,
    viewerMemberId: memberId,
    partnerMemberId: partner.memberId,
  });
  const recordLine = offRecordLine({
    offRecord: data.offRecord,
    selfMemberId: memberId,
    names: data.names,
  });
  const { phase, joinedAtMs } = session.snapshot;
  const joined = joinedAtMs !== null;
  const live = phase === "connected" || phase === "reconnecting";

  useLayoutEffect(() => {
    navigation.setOptions({ statusBarStyle: joined ? "light" : "auto" });
  }, [joined, navigation]);

  if (!joined) {
    return (
      <Doorway
        emoji=""
        title={title}
        subtitle={null}
        closed={closed}
        scheduledFor={null}
        present={data.present}
        joining={session.joining}
        joinFailed={session.joinFailed}
        notice={ringing ? m.calls_dm_ringing({ name: partner.name }) : undefined}
        onJoin={(choice) => void session.join(choice)}
        onClose={session.close}
      />
    );
  }

  return (
    <View className="flex-1">
      <CallStage
        noun="call"
        title={title}
        circleEmoji=""
        snapshot={session.snapshot}
        names={data.names}
        users={data.users}
        offRecordLine={recordLine}
        canEnd={call.status === "live"}
        onToggleMic={() => void session.toggleMic()}
        onToggleCamera={() => void session.toggleCamera()}
        onFlipCamera={() => void session.flipCamera()}
        onLeave={() => void session.leave()}
        onEnd={(lastMember) => void session.end(lastMember)}
        onRejoin={() => void session.rejoin()}
        onPeopleOpened={() =>
          captureMobileEvent("call_panel_opened", {
            call_id: call.id,
            tab: "people",
            via: "control_bar",
          })
        }
      />

      {live ? (
        <View
          className="absolute"
          style={{
            right: MENU_INSET,
            top: insets.top + (STRIP_HEIGHT - OFF_RECORD_MENU_SIZE) / 2,
          }}
        >
          <OffRecordMenu offRecord={offRecord} />
        </View>
      ) : null}

      {ringing ? (
        <View
          pointerEvents="none"
          accessibilityLiveRegion="polite"
          className="absolute inset-x-0 items-center px-3"
          style={{
            top: insets.top + STRIP_HEIGHT + (live && recordLine !== null ? NOTICE_HEIGHT : 0),
          }}
        >
          <View className="rounded-full bg-white/15 px-3 py-1.5">
            <PulsingText className="text-footnote text-white">
              {m.calls_dm_ringing({ name: partner.name })}
            </PulsingText>
          </View>
        </View>
      ) : null}
    </View>
  );
};

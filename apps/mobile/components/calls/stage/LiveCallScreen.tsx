import type { CallLocation } from "@/components/calls/callLinks";
import type { CallJoinSource } from "@/components/calls/joinCall";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { useNavigation } from "expo-router";
import { useLayoutEffect, useState } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CallStage } from "@/components/calls/stage/CallStage";
import { ConnectedLiveCallScreen } from "@/components/calls/stage/ConnectedLiveCallScreen";
import { Doorway } from "@/components/calls/stage/Doorway";
import { memberCallApi } from "@/components/calls/stage/liveCallApi";
import { offRecordLine } from "@/components/calls/stage/stageText";
import { useLiveCall } from "@/components/calls/stage/useLiveCall";
import { useLiveCallData } from "@/components/calls/stage/useLiveCallData";
import { usePostCalls } from "@/components/calls/usePostCalls";
import { NotFoundState } from "@/components/NotFoundState";
import { SheetHeader } from "@/components/native/SheetHeader";
import { captureMobileEvent } from "@/lib/analytics";
import { useMyMemberId } from "@/lib/member";

export interface LiveCallScreenProps {
  location: CallLocation;
  source: CallJoinSource;
}

interface MemberLiveCallScreenProps extends LiveCallScreenProps {
  mirrorPending: boolean;
}

const MemberLiveCallScreen = ({ location, source, mirrorPending }: MemberLiveCallScreenProps) => {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const memberId = useMyMemberId();
  const data = useLiveCallData(location.callId);
  const { call } = data;
  const teamId = call?.teamId ?? "";
  const postCalls = usePostCalls({ postId: location.postId, teamId, teamSlug: location.teamSlug });
  const [api] = useState(() => memberCallApi(location.callId));
  const session = useLiveCall({
    location,
    source,
    teamId,
    scheduled: (call?.scheduledFor ?? null) !== null,
    api,
    analyticsCallId: location.callId,
    participantKind: "member",
  });

  const joined = session.snapshot.joinedAtMs !== null;

  useLayoutEffect(() => {
    navigation.setOptions({ statusBarStyle: joined ? "light" : "auto" });
  }, [joined, navigation]);

  if (joined) {
    return (
      <CallStage
        noun="meeting"
        title={data.title}
        circleEmoji={data.circleEmoji}
        snapshot={session.snapshot}
        names={data.names}
        users={data.users}
        offRecordLine={offRecordLine({
          offRecord: data.offRecord,
          selfMemberId: memberId,
          names: data.names,
        })}
        canEnd={call !== undefined && postCalls.canEnd(call)}
        onToggleMic={() => void session.toggleMic()}
        onToggleCamera={() => void session.toggleCamera()}
        onFlipCamera={() => void session.flipCamera()}
        onLeave={() => void session.leave()}
        onEnd={(lastMember) => void session.end(lastMember)}
        onRejoin={() => void session.rejoin()}
        onPeopleOpened={() =>
          captureMobileEvent("call_panel_opened", {
            call_id: location.callId,
            tab: "people",
            via: "control_bar",
          })
        }
      />
    );
  }

  if (call === undefined) {
    return (
      <View className="flex-1 bg-background">
        <View style={{ paddingTop: insets.top }}>
          <SheetHeader
            title=""
            cancel={{ label: m.common_actions_close(), onPress: session.close }}
          />
        </View>
        {data.missing && !mirrorPending ? (
          <NotFoundState message={m.calls_stage_member_page_missing({ noun: "meeting" })} />
        ) : null}
      </View>
    );
  }

  return (
    <Doorway
      emoji={data.circleEmoji}
      title={data.title}
      subtitle={data.subtitle}
      closed={call.status === "ended" || call.status === "cancelled"}
      scheduledFor={call.status === "scheduled" ? call.scheduledFor : null}
      present={data.present}
      joining={session.joining}
      joinFailed={session.joinFailed}
      onJoin={(choice) => void session.join(choice)}
      onCopyLink={() => void postCalls.copyLink(call, "menu")}
      onClose={session.close}
    />
  );
};

export const LiveCallScreen = ({ location, source }: LiveCallScreenProps) => {
  const [call] = useQuery(queries.calls.byId({ callId: location.callId }));
  const [mirror, mirrorDetails] = useQuery(queries.calls.mirrorById({ mirrorId: location.callId }));

  if (call === undefined && mirror !== undefined && mirror.postId === location.postId) {
    return <ConnectedLiveCallScreen mirror={mirror} location={location} source={source} />;
  }

  return (
    <MemberLiveCallScreen
      location={location}
      source={source}
      mirrorPending={mirrorDetails.type !== "complete"}
    />
  );
};

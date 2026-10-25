import type { JSONContent } from "@tiptap/core";
import type { AvatarUser } from "@/components/AvatarWrapper";
import type { CallLocation } from "@/components/calls/callLinks";
import type { CallMirrorRecord } from "@/components/calls/callMirror";
import type { CallJoinSource } from "@/components/calls/joinCall";
import { m } from "@reintersect/copy/messages";
import { plainTextFromContent } from "@reintersect/tiptap/isomorphic";
import { useNavigation } from "expo-router";
import { useLayoutEffect, useState } from "react";
import { callDisplayTitle } from "@/components/calls/callFormat";
import {
  mirrorPeople,
  presentMirrorPeople,
  toMirrorCallPerson,
} from "@/components/calls/callMirror";
import { mirrorDetached } from "@/components/calls/callMirrorConnection";
import { CallStage } from "@/components/calls/stage/CallStage";
import { Doorway } from "@/components/calls/stage/Doorway";
import { connectedCallApi } from "@/components/calls/stage/liveCallApi";
import { useLiveCall } from "@/components/calls/stage/useLiveCall";
import { useCircleConnection } from "@/components/connect/useCircleConnection";
import { captureMobileEvent } from "@/lib/analytics";

const NO_NAMES: ReadonlyMap<string, string> = new Map();
const NO_USERS: ReadonlyMap<string, AvatarUser> = new Map();

export interface ConnectedLiveCallScreenProps {
  mirror: CallMirrorRecord;
  location: CallLocation;
  source: CallJoinSource;
}

export const ConnectedLiveCallScreen = ({
  mirror,
  location,
  source,
}: ConnectedLiveCallScreenProps) => {
  const navigation = useNavigation();
  const connection = useCircleConnection(mirror.teamId);
  const [api] = useState(() => connectedCallApi(mirror.id));
  const session = useLiveCall({
    location,
    source,
    teamId: mirror.teamId,
    scheduled: mirror.scheduledFor !== null,
    api,
    analyticsCallId: mirror.originCallId,
    participantKind: "external",
    memberWorkspace: mirror.originWorkspaceName,
  });
  const closed = mirror.status === "ended" || mirror.status === "cancelled";
  const detached =
    connection.complete &&
    mirrorDetached({ originPeerId: mirror.originPeerId, connection: connection.identity });
  const enterable = !(closed || detached) && connection.writable;
  const conversationTitle =
    plainTextFromContent(mirror.post?.title as JSONContent | undefined).trim() ||
    m.common_labels_untitled_conversation();
  const title = callDisplayTitle(mirror.title, conversationTitle);
  const emoji = mirror.team?.emoji ?? "";
  const joined = session.snapshot.joinedAtMs !== null;

  useLayoutEffect(() => {
    navigation.setOptions({ statusBarStyle: joined ? "light" : "auto" });
  }, [joined, navigation]);

  if (joined) {
    return (
      <CallStage
        noun="meeting"
        title={title}
        circleEmoji={emoji}
        snapshot={session.snapshot}
        names={NO_NAMES}
        users={NO_USERS}
        offRecordLine={null}
        canEnd={false}
        onToggleMic={() => void session.toggleMic()}
        onToggleCamera={() => void session.toggleCamera()}
        onFlipCamera={() => void session.flipCamera()}
        onLeave={() => void session.leave()}
        onEnd={(lastMember) => void session.end(lastMember)}
        onRejoin={() => void session.rejoin()}
        onPeopleOpened={() =>
          captureMobileEvent("call_panel_opened", {
            call_id: mirror.originCallId,
            tab: "people",
            via: "control_bar",
          })
        }
      />
    );
  }

  return (
    <Doorway
      emoji={emoji}
      title={title}
      subtitle={mirror.title?.trim() ? conversationTitle : null}
      closed={closed}
      scheduledFor={mirror.status === "scheduled" ? mirror.scheduledFor : null}
      present={presentMirrorPeople(mirrorPeople(mirror)).map(toMirrorCallPerson)}
      joining={session.joining}
      joinFailed={session.joinFailed}
      notice={detached ? m.connect_calls_doorway_detached() : undefined}
      onJoin={enterable ? (choice) => void session.join(choice) : undefined}
      onClose={session.close}
    />
  );
};

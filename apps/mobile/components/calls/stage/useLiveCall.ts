import type { CallLocation } from "@/components/calls/callLinks";
import type { CallJoinSource } from "@/components/calls/joinCall";
import type {
  CallMediaChoice,
  LiveCallApi,
  LiveCallParticipantKind,
} from "@/components/calls/stage/types";
import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import { trackJoinFailed } from "@/components/calls/stage/callAnalytics";
import {
  connectFailureKind,
  presentJoinRefusal,
  presentNetworkFailure,
} from "@/components/calls/stage/joinFailure";
import { useLiveCallRoom } from "@/components/calls/stage/useLiveCallRoom";
import { captureMobileEvent } from "@/lib/analytics";
import { haptics } from "@/lib/haptics";

export interface UseLiveCallOptions {
  readonly location: CallLocation;
  readonly source: CallJoinSource;
  readonly teamId: string;
  readonly scheduled: boolean;
  readonly api: LiveCallApi;
  readonly analyticsCallId: string;
  readonly participantKind: LiveCallParticipantKind;
  readonly memberWorkspace?: string;
}

export const useLiveCall = ({
  location,
  source,
  teamId,
  scheduled,
  api,
  analyticsCallId,
  participantKind,
  memberWorkspace,
}: UseLiveCallOptions) => {
  const router = useRouter();
  const { postId, teamSlug } = location;
  const analytics = { callId: analyticsCallId, participantKind };
  const { room, snapshot, mounted } = useLiveCallRoom(analytics, memberWorkspace ?? null);
  const [joining, setJoining] = useState(false);
  const [joinFailed, setJoinFailed] = useState(false);
  const inFlight = useRef(false);

  const close = () => router.back();

  const openCall = (otherCallId: string, otherPostId: string) =>
    router.replace({
      pathname: "/call/[callId]/live",
      params: { callId: otherCallId, postId: otherPostId, teamSlug },
    });

  const failed = (choice: CallMediaChoice) => {
    if (room.getSnapshot().joinedAtMs === null) {
      haptics.error();
      setJoinFailed(true);
      return;
    }

    presentNetworkFailure(() => void attempt(choice), "meeting");
  };

  const connect = async (choice: CallMediaChoice) => {
    const outcome = await api.join();

    if (!mounted.current) return;

    if (outcome._tag === "NetworkFailed") {
      trackJoinFailed(analytics, "network");
      failed(choice);
      return;
    }

    if (outcome._tag !== "Granted") {
      presentJoinRefusal({
        refusal: outcome,
        actions: { retry: () => void attempt(choice), openCall, close },
        noun: "meeting",
      });
      return;
    }

    const participantSid = await room.connect({ ...choice, ...outcome.grant });

    if (participantSid !== null) {
      void api.connected(participantSid);
      return;
    }

    if (!mounted.current) return;

    trackJoinFailed(
      analytics,
      connectFailureKind(room.getSnapshot().disconnectReason) ?? "connect",
    );
    failed(choice);
  };

  const attempt = async (choice: CallMediaChoice) => {
    if (inFlight.current) return;

    inFlight.current = true;
    setJoining(true);
    setJoinFailed(false);

    try {
      await connect(choice);
    } finally {
      inFlight.current = false;
      setJoining(false);
    }
  };

  const join = async (choice: CallMediaChoice) => {
    if (inFlight.current) return;

    captureMobileEvent("call_join_requested", {
      post_id: postId,
      target_circle_id: teamId,
      call_id: analyticsCallId,
      mode: scheduled ? "scheduled" : "instant",
      source,
      preview_skipped: false,
      mic_enabled: choice.mic,
      camera_enabled: choice.cam,
      participant_kind: participantKind,
    });
    await attempt(choice);
  };

  const leave = async () => {
    await room.leave("button");
    close();
  };

  const end = async (lastMember: boolean) => {
    if (await room.endForEveryone(api.end, lastMember)) close();
  };

  return {
    snapshot,
    joining,
    joinFailed,
    join,
    rejoin: () => attempt(room.choice),
    leave,
    end,
    close,
    toggleMic: room.toggleMic,
    toggleCamera: room.toggleCamera,
    flipCamera: room.flipCamera,
  };
};

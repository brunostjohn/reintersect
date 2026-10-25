import type { CallMediaChoice, LiveCallAnalytics } from "@/components/calls/stage/types";
import type { DmCallEntry } from "./types";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { trackJoinFailed } from "@/components/calls/stage/callAnalytics";
import {
  connectFailureKind,
  presentJoinRefusal,
  presentNetworkFailure,
} from "@/components/calls/stage/joinFailure";
import { memberCallApi } from "@/components/calls/stage/liveCallApi";
import { useMediaPermissions } from "@/components/calls/stage/mediaPermissions";
import { useLiveCallRoom } from "@/components/calls/stage/useLiveCallRoom";
import { captureMobileEvent } from "@/lib/analytics";
import { haptics } from "@/lib/haptics";
import { dmChatHref } from "./dmCallRoutes";

export interface UseDmLiveCallOptions {
  readonly callId: string;
  readonly partnerMemberId: string;
  readonly entry: DmCallEntry;
  readonly enterable: boolean;
  readonly scheduled: boolean;
}

export const useDmLiveCall = ({
  callId,
  partnerMemberId,
  entry,
  enterable,
  scheduled,
}: UseDmLiveCallOptions) => {
  const router = useRouter();
  const analytics: LiveCallAnalytics = { callId, participantKind: "member" };
  const { room, snapshot, mounted } = useLiveCallRoom(analytics, null);
  const { ensure } = useMediaPermissions();
  const [api] = useState(() => memberCallApi(callId));
  const [joining, setJoining] = useState(entry.skipPreview && enterable);
  const [joinFailed, setJoinFailed] = useState(false);
  const inFlight = useRef(false);
  const entered = useRef(false);

  const close = () => router.back();

  const backToChat = () => router.dismissTo(dmChatHref(partnerMemberId));

  const openCall = (otherCallId: string, postId: string) =>
    router.replace({ pathname: "/call/[callId]/live", params: { callId: otherCallId, postId } });

  const failed = (choice: CallMediaChoice) => {
    if (room.getSnapshot().joinedAtMs === null) {
      haptics.error();
      setJoinFailed(true);
      return;
    }

    presentNetworkFailure(() => void attempt(choice), "call");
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
        noun: "call",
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

  const request = async (choice: CallMediaChoice, previewSkipped: boolean) => {
    if (inFlight.current) return;

    captureMobileEvent("call_join_requested", {
      call_id: callId,
      mode: scheduled ? "scheduled" : "instant",
      source: entry.source,
      preview_skipped: previewSkipped,
      mic_enabled: choice.mic,
      camera_enabled: choice.cam,
      participant_kind: "member",
    });
    await attempt(choice);
  };

  const enterWithoutPreview = async () => {
    const mic = await ensure("microphone");
    const cam = await ensure("camera");

    if (!mounted.current) return;

    await request({ mic, cam }, true);
  };

  useEffect(() => {
    if (!(entry.skipPreview && enterable) || entered.current) return;

    entered.current = true;
    void enterWithoutPreview();
  });

  const leave = async () => {
    await room.leave("button");
    backToChat();
  };

  const end = async (lastMember: boolean) => {
    if (await room.endForEveryone(api.end, lastMember)) backToChat();
  };

  return {
    snapshot,
    joining,
    joinFailed,
    join: (choice: CallMediaChoice) => request(choice, false),
    rejoin: () => attempt(room.choice),
    leave,
    end,
    close,
    backToChat,
    toggleMic: room.toggleMic,
    toggleCamera: room.toggleCamera,
    flipCamera: room.flipCamera,
  };
};

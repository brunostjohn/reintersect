import { m } from "@reintersect/copy/messages";
import { Option, Schema } from "effect";
import { useLocalSearchParams } from "expo-router";
import { NativeModules } from "react-native";
import { CallJoinSource } from "@/components/calls/joinCall";
import { NotFoundState } from "@/components/NotFoundState";

type LiveCallModule = typeof import("@/components/calls/stage/LiveCallScreen");

const LiveCall =
  NativeModules.WebRTCModule == null
    ? null
    : (require("@/components/calls/stage/LiveCallScreen") as LiveCallModule).LiveCallScreen;

const decodeJoinSource = Schema.decodeUnknownOption(CallJoinSource);

export default function LiveCallRoute() {
  const { callId, postId, teamSlug, source } = useLocalSearchParams<{
    callId: string;
    postId?: string;
    teamSlug?: string;
    source?: string;
  }>();

  if (LiveCall === null) return <NotFoundState message={m.mobile_calls_live_update_required()} />;

  if (postId === undefined || postId === "") {
    return <NotFoundState message={m.calls_stage_member_page_missing({ noun: "meeting" })} />;
  }

  return (
    <LiveCall
      key={callId}
      location={{ callId, postId, teamSlug: teamSlug ?? "" }}
      source={Option.getOrElse(decodeJoinSource(source), () => "direct" as const)}
    />
  );
}

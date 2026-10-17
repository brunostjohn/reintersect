import { m } from "@reintersect/copy/messages";
import { useLocalSearchParams } from "expo-router";
import { NativeModules } from "react-native";
import { NotFoundState } from "@/components/NotFoundState";

type DmCallModule = typeof import("@/components/calls/dm/DmCallScreen");

const DmCall =
  NativeModules.WebRTCModule == null
    ? null
    : (require("@/components/calls/dm/DmCallScreen") as DmCallModule).DmCallScreen;

export default function DmCallRoute() {
  const { id, callId, skip, source } = useLocalSearchParams<{
    id: string;
    callId: string;
    skip?: string;
    source?: string;
  }>();

  if (DmCall === null) return <NotFoundState message={m.mobile_calls_live_update_required()} />;

  return <DmCall key={callId} partnerMemberId={id} callId={callId} params={{ skip, source }} />;
}

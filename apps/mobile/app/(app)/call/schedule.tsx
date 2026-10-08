import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import { MoveCallForm } from "@/components/calls/schedule/MoveCallForm";
import { ScheduleCallForm } from "@/components/calls/schedule/ScheduleCallForm";
import { NotFoundState } from "@/components/NotFoundState";

const MoveCallScreen = ({ callId }: { callId: string }) => {
  const [call, details] = useQuery(queries.calls.byId({ callId }));
  const scheduledFor = call?.scheduledFor ?? null;

  if (call && scheduledFor !== null && call.status === "scheduled") {
    return <MoveCallForm key={call.id} call={{ ...call, scheduledFor }} />;
  }
  if (details.type === "complete") return <NotFoundState message={m.calls_recap_missing()} />;

  return <View className="flex-1 bg-elevated" />;
};

export default function ScheduleCallScreen() {
  const { postId, callId } = useLocalSearchParams<{
    postId: string;
    teamSlug?: string;
    teamId?: string;
    callId?: string;
  }>();

  if (callId) return <MoveCallScreen callId={callId} />;

  return <ScheduleCallForm postId={postId} />;
}

import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import { InviteCallForm } from "@/components/calls/InviteCallForm";
import { NotFoundState } from "@/components/NotFoundState";

export default function InviteCallScreen() {
  const { callId } = useLocalSearchParams<{ callId: string }>();
  const [call, details] = useQuery(queries.calls.byId({ callId }));

  if (call && (call.status === "scheduled" || call.status === "live")) {
    return <InviteCallForm key={call.id} call={call} />;
  }
  if (details.type === "complete") return <NotFoundState message={m.calls_recap_missing()} />;

  return <View className="flex-1 bg-elevated" />;
}

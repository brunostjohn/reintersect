import type { RecapPane } from "@/components/calls/types";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { useRouter } from "expo-router";
import { SearchX } from "lucide-react-native";
import { View } from "react-native";
import { useRecapCall } from "@/components/calls/recap/useRecapCall";
import { EmptyState } from "@/components/EmptyState";
import { useMyMemberId } from "@/lib/member";
import { DmRecapDocument } from "./DmRecapDocument";
import { dmCallPartner, isPairCall, otherPairMemberId } from "./dmCallPartner";
import { dmChatHref } from "./dmCallRoutes";

export interface DmRecapScreenProps {
  partnerMemberId: string;
  callId: string;
  initialPane: RecapPane;
  focusSeq: number | undefined;
  focusMessageId: string | undefined;
}

export const DmRecapScreen = ({
  partnerMemberId,
  callId,
  initialPane,
  focusSeq,
  focusMessageId,
}: DmRecapScreenProps) => {
  const router = useRouter();
  const memberId = useMyMemberId();
  const found = useRecapCall(callId);
  const paired = found.call !== undefined && isPairCall(found.call, partnerMemberId);
  const call = paired ? found.call : undefined;
  const partnerId = (call && otherPairMemberId(call, memberId)) ?? partnerMemberId;
  const [person, personDetails] = useQuery(queries.people.person({ memberId: partnerId }));
  const missing =
    !found.enabled ||
    found.missing ||
    (found.call !== undefined && !paired) ||
    (personDetails.type === "complete" && person === undefined);

  if (missing) {
    return (
      <View testID="dmRecapMissing" className="flex-1 items-center justify-center bg-background">
        <EmptyState
          icon={SearchX}
          message={m.calls_dm_recap_missing()}
          action={{
            label: m.calls_dm_back_to_chat(),
            onPress: () => router.dismissTo(dmChatHref(partnerMemberId)),
          }}
        />
      </View>
    );
  }

  if (call === undefined || person === undefined) return <View className="flex-1 bg-background" />;

  return (
    <DmRecapDocument
      recap={{
        ...found,
        call,
        title: m.calls_dm_title({ name: dmCallPartner(partnerId, person.user).name }),
        circle: "",
        canDelete: call.status === "ended" && found.status !== "deleted",
      }}
      call={call}
      partnerMemberId={partnerId}
      initialPane={initialPane}
      focusSeq={focusSeq}
      focusMessageId={focusMessageId}
    />
  );
};

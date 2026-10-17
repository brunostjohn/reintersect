import type { DmCallEntryParams } from "./dmCallRoutes";
import type { DmCall, DmCallPartner } from "./types";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { Button, Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SheetHeader } from "@/components/native/SheetHeader";
import { useMyMemberId } from "@/lib/member";
import { DmCallNoAnswer } from "./DmCallNoAnswer";
import { DmCallRoom } from "./DmCallRoom";
import { dmCallPartner, isPairCall, otherPairMemberId } from "./dmCallPartner";
import { dmChatHref, resolveDmCallEntry } from "./dmCallRoutes";
import { isRingingForViewer, isUnanswered } from "./dmCallState";
import { useDmCallStart } from "./useDmCallStart";
import { useDmCallsFlag } from "./useDmCallsEnabled";

interface DmCallViewProps {
  call: DmCall;
  partner: DmCallPartner;
  params: DmCallEntryParams;
}

const DmCallView = ({ call, partner, params }: DmCallViewProps) => {
  const router = useRouter();
  const memberId = useMyMemberId();
  const dmStart = useDmCallStart();
  const [entry] = useState(() =>
    resolveDmCallEntry(
      params,
      isRingingForViewer({ call, viewerMemberId: memberId, nowMs: Date.now() }),
    ),
  );

  if (isUnanswered(call, memberId)) {
    return (
      <DmCallNoAnswer
        partner={partner}
        calling={dmStart.pending}
        onCallAgain={() =>
          void dmStart.start({
            partnerMemberId: partner.memberId,
            openCallId: undefined,
            source: "dm_header",
            replace: true,
          })
        }
        onBackToChat={() => router.dismissTo(dmChatHref(partner.memberId))}
      />
    );
  }

  return <DmCallRoom call={call} partner={partner} entry={entry} />;
};

export interface DmCallScreenProps {
  partnerMemberId: string;
  callId: string;
  params: DmCallEntryParams;
}

export const DmCallScreen = ({ partnerMemberId, callId, params }: DmCallScreenProps) => {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const memberId = useMyMemberId();
  const flag = useDmCallsFlag();
  const [found, callDetails] = useQuery(flag === true && queries.calls.byId({ callId }));
  const call = found !== undefined && isPairCall(found, partnerMemberId) ? found : null;
  const partnerId = (call && otherPairMemberId(call, memberId)) ?? partnerMemberId;
  const [person, personDetails] = useQuery(queries.people.person({ memberId: partnerId }));
  const missing =
    flag === false ||
    (personDetails.type === "complete" && person === undefined) ||
    (callDetails.type === "complete" && call === null);

  if (call !== null && person !== undefined) {
    return (
      <DmCallView
        key={call.id}
        call={call}
        partner={dmCallPartner(partnerId, person.user)}
        params={params}
      />
    );
  }

  return (
    <View className="flex-1 bg-background">
      <View style={{ paddingTop: insets.top }}>
        <SheetHeader
          title=""
          cancel={{ label: m.common_actions_close(), onPress: () => router.back() }}
        />
      </View>
      {missing ? (
        <View
          testID="dmCallMissing"
          className="flex-1 items-center justify-center gap-3 p-6"
          style={{ paddingBottom: insets.bottom + 24 }}
        >
          <Text className="text-center text-muted-foreground text-sm">{m.calls_dm_missing()}</Text>
          <Button
            variant="outline"
            size="sm"
            onPress={() => router.dismissTo(dmChatHref(partnerMemberId))}
          >
            <Text>{m.calls_dm_back_to_chat()}</Text>
          </Button>
        </View>
      ) : null}
    </View>
  );
};

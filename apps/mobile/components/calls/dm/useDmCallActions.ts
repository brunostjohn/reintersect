import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { useRouter } from "expo-router";
import { haptics } from "@/lib/haptics";
import { dmCallHref, dmRecapHref } from "./dmCallRoutes";
import { useDmCallStart } from "./useDmCallStart";
import { useDmCallsEnabled } from "./useDmCallsEnabled";

export const useDmCallActions = (partnerId: string) => {
  const router = useRouter();
  const enabled = useDmCallsEnabled();
  const dmStart = useDmCallStart();
  const [openCall] = useQuery(enabled && queries.calls.dmOpen({ partnerMemberId: partnerId }));

  return {
    open: openCall ?? null,
    starting: dmStart.pending,
    start: () =>
      void dmStart.start({
        partnerMemberId: partnerId,
        openCallId: openCall?.id,
        source: "dm_header",
      }),
    join: (callId: string) => {
      haptics.press();
      router.push(
        dmCallHref(
          { partnerMemberId: partnerId, callId },
          { skipPreview: false, source: "dm_chat" },
        ),
      );
    },
    callBack: () =>
      void dmStart.start({
        partnerMemberId: partnerId,
        openCallId: openCall?.id,
        source: "dm_chat",
      }),
    openRecap: (callId: string) => router.push(dmRecapHref({ partnerMemberId: partnerId, callId })),
  };
};

export type DmCallActions = ReturnType<typeof useDmCallActions>;

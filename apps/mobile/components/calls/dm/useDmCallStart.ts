import type { DmCallEntrySource } from "./types";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import { haptics } from "@/lib/haptics";
import { observeMutation } from "@/lib/optimisticMutation";
import { showToast } from "@/lib/toast";
import { dmCallHref } from "./dmCallRoutes";

export interface DmCallStartOptions {
  readonly partnerMemberId: string;
  readonly openCallId: string | undefined;
  readonly source: DmCallEntrySource;
  readonly replace?: boolean;
}

export const useDmCallStart = () => {
  const zero = useZero();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);

  const start = async ({
    partnerMemberId,
    openCallId,
    source,
    replace = false,
  }: DmCallStartOptions) => {
    const enter = (target: string) => {
      const href = dmCallHref({ partnerMemberId, callId: target }, { skipPreview: true, source });

      if (replace) router.replace(href);
      else router.push(href);
    };

    if (openCallId !== undefined) {
      haptics.press();
      enter(openCallId);
      return;
    }

    if (inFlight.current) return;

    inFlight.current = true;
    setPending(true);
    haptics.press();

    const callId = createId();
    const started = await observeMutation(() =>
      zero.mutate(
        mutators.calls.startDm({
          callId,
          partnerMemberId,
          callerParticipantId: createId(),
          partnerParticipantId: createId(),
          messageId: createId(),
          conversationId: createId(),
          reverseConversationId: createId(),
        }),
      ),
    ).confirmed;

    inFlight.current = false;
    setPending(false);

    if (!started) {
      showToast({ kind: "error", title: m.calls_dm_start_failed() });
      return;
    }

    enter(callId);
  };

  return { pending, start };
};

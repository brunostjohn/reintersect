import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { mutators, queries } from "@reintersect/zero";
import { useEffect, useState } from "react";
import { agreedNudges } from "@/components/chat/model/cardRows";
import { useMyMemberId } from "@/lib/member";
import { observeMutation } from "@/lib/optimisticMutation";
import { showToast } from "@/lib/toast";
import { heldNudges, nextHeldAt, nudgeStack, writingDecisions } from "./nudgeStack";

const reportFailure = (confirmed: Promise<boolean>, title: string) =>
  void confirmed.then((ok) => {
    if (!ok) showToast({ kind: "error", title });
  });

export const useAgreedNudges = (teamId: string) => {
  const zero = useZero();
  const viewerId = useMyMemberId();
  const [rows] = useQuery(queries.circleChat.agreedNudges({ teamId }));
  const [selected, setSelected] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now);
  const agreed = agreedNudges(rows ?? [], viewerId);
  const stack = nudgeStack({ nudges: heldNudges({ nudges: agreed, now }), selected });
  const heldAt = nextHeldAt({ nudges: agreed, now });
  const writing = stack.current !== null && writingDecisions(rows ?? []).has(stack.current.postId);

  useEffect(() => {
    if (heldAt === null) return;

    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, heldAt - Date.now()));

    return () => clearTimeout(timer);
  }, [heldAt]);

  const confirm = (postId: string) =>
    reportFailure(
      observeMutation(() =>
        zero.mutate(
          mutators.circleChat.confirmAgreed({
            teamId,
            postId,
            decisionRunId: createId(),
            resultDecisionId: createId(),
            correctionId: createId(),
          }),
        ),
      ).confirmed,
      m.circle_chat_machine_agreed_confirm_failed(),
    );

  const dismiss = (postId: string) =>
    reportFailure(
      observeMutation(() =>
        zero.mutate(
          mutators.circleChat.dismissAgreed({
            teamId,
            postId,
            dismissedAt: Date.now(),
            correctionId: createId(),
          }),
        ),
      ).confirmed,
      m.circle_chat_machine_agreed_dismiss_failed(),
    );

  return { stack, writing, select: setSelected, confirm, dismiss };
};

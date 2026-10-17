import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { createUlid } from "@reintersect/database/ulid";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { useState } from "react";
import { joinCall } from "@/components/calls/joinCall";
import { useCallsEnabled } from "@/components/calls/useCallsEnabled";
import { observeMutation } from "@/lib/optimisticMutation";
import { showToast } from "@/lib/toast";

interface CircleCallStartOptions {
  readonly teamId: string;
  readonly teamSlug: string;
}

export const useCircleCallStart = ({ teamId, teamSlug }: CircleCallStartOptions) => {
  const zero = useZero();
  const enabled = useCallsEnabled();
  const [pending, setPending] = useState(false);

  const start = () => {
    if (pending) return;

    const callId = createId();
    const postId = createId();
    const createdAt = Date.now();

    setPending(true);
    const outcome = observeMutation(() =>
      zero.mutate(
        mutators.circleChat.startCall({
          teamId,
          entryId: createUlid(createdAt),
          createdAt,
          call: {
            callId,
            postId,
            teamId,
            mode: "instant",
            scheduledFor: null,
            invitees: [],
            inviteEmails: [],
          },
        }),
      ),
    );

    void outcome.confirmed.then((confirmed) => {
      setPending(false);
      if (!confirmed) {
        showToast({ kind: "error", title: m.calls_start_failed() });
        return;
      }

      void joinCall({ callId, postId, teamSlug, source: "circle_chat" });
    });
  };

  return { enabled, pending, start };
};

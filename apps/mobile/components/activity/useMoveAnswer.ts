import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { useState } from "react";
import { observeMutation } from "@/lib/optimisticMutation";
import { showToast } from "@/lib/toast";

export const useMoveAnswer = (id: string) => {
  const zero = useZero();
  const [pending, setPending] = useState(false);

  const answer = (approve: boolean) => {
    if (pending) return;

    setPending(true);
    const outcome = observeMutation(() =>
      zero.mutate(
        mutators.dm.resolveMove({
          id,
          approve,
          postId: createId(),
          linkMessageId: createId(),
          conversationId: createId(),
          reverseConversationId: createId(),
          decidedAt: Date.now(),
        }),
      ),
    );
    void outcome.applied.then(() => setPending(false));
    void outcome.confirmed.then((confirmed) => {
      if (!confirmed) showToast({ kind: "error", title: m.dm_extras_move_resolve_failed() });
    });
  };

  return { pending, answer };
};

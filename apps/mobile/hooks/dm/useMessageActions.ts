import type { ChatMessage } from "@/components/dms/dmContext";
import { createId } from "@paralleldrive/cuid2";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { runMutation } from "@/lib/runMutation";

export const useMessageActions = () => {
  const z = useZero();

  const toggleReaction = (message: ChatMessage, emoji: string, isReacted: boolean) => {
    runMutation(
      isReacted
        ? z.mutate(mutators.messageReaction.delete({ emoji, messageId: message.id }))
        : z.mutate(
            mutators.messageReaction.create({
              createdAt: Date.now(),
              emoji,
              messageId: message.id,
              id: createId(),
            }),
          ),
    );
  };

  return { toggleReaction };
};

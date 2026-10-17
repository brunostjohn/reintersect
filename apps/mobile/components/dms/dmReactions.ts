import type {
  ChatExtraMenuItems,
  ChatReactions,
  ChatSurface,
} from "@/components/chat/model/surface";
import type { NativeMenuItem } from "@/components/native/types";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { mutators, queries } from "@reintersect/zero";
import { useContext } from "react";
import { agentReactionItems, reactionEmojiName } from "@/components/chat/extras/agentReactionItems";
import { ChatExtrasContext } from "@/components/chat/extras/chatExtrasContext";
import { useSurfaceReactions, useSurfaceWritable } from "@/components/chat/model/surfaceHooks";
import { DmMoveMenuContext } from "@/components/dms/move/moveMenu";
import { observeMutation } from "@/lib/optimisticMutation";
import { runMutation } from "@/lib/runMutation";
import { showToast } from "@/lib/toast";
import { dmExtraMenuItems } from "./dmExtraMenu";

const NO_ITEMS: ReadonlyArray<NativeMenuItem> = [];

export const useDmReactions = (): ChatReactions => {
  const zero = useZero();

  return {
    react: ({ message, emoji }) =>
      runMutation(
        zero.mutate(
          mutators.messageReaction.create({
            emoji,
            messageId: message.messageId,
            id: createId(),
            createdAt: Date.now(),
          }),
        ),
      ),
    unreact: ({ message, emoji }) =>
      runMutation(
        zero.mutate(mutators.messageReaction.delete({ emoji, messageId: message.messageId })),
      ),
    removeAgent: ({ message, emoji }) =>
      void observeMutation(() =>
        zero.mutate(mutators.messageReaction.deleteAgent({ emoji, messageId: message.messageId })),
      ).confirmed.then((confirmed) => {
        if (!confirmed) {
          showToast({ kind: "error", title: m.dm_extras_agent_reaction_remove_failed() });
        }
      }),
  };
};

export const useDmExtraMenuItems = (surface: ChatSurface): ChatExtraMenuItems => {
  const { removeAgent } = useSurfaceReactions(surface);
  const writable = useSurfaceWritable(surface);
  const extras = useContext(ChatExtrasContext);
  const move = useContext(DmMoveMenuContext);
  const [customEmoji] = useQuery(queries.customEmoji.workspace({}));

  return (row) =>
    dmExtraMenuItems({
      followUp:
        extras === null
          ? NO_ITEMS
          : extras.itemsFor({ row, writable: writable.current, removeAgent: undefined }),
      move: move === null ? NO_ITEMS : move.itemsFor(row),
      agentReactions:
        removeAgent === undefined || !writable.current
          ? NO_ITEMS
          : agentReactionItems({
              row,
              emojiName: (emoji) => reactionEmojiName(emoji, customEmoji),
              onRemove: (emoji) => removeAgent({ message: row, emoji }),
            }),
    });
};

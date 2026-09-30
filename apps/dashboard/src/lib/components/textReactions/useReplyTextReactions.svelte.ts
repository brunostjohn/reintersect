import type { ConversationEventReply } from "$lib/components/teams/postView/types";
import type { TextReactionTarget } from "./types.ts";
import { usePostExecuteState } from "$lib/components/teams/postView/postExecuteState.svelte";
import { useTextReactionAnchors } from "./useTextReactionAnchors.svelte.ts";

export const useReplyTextReactions = (getReply: () => ConversationEventReply) => {
  const execute = usePostExecuteState();

  const target = $derived<TextReactionTarget>({
    kind: "reply",
    id: getReply().id,
    postId: getReply().postId,
    teamId: execute.teamId,
    rootReplyId: getReply().repliesToId ?? getReply().id,
  });
  const anchors = useTextReactionAnchors(() => ({
    target,
    reactions: getReply().reactions,
  }));
  const bodyAttributes = $derived({
    "data-anchor-kind": "reply",
    "data-anchor-id": getReply().id,
    "data-anchor-post-id": getReply().postId,
    "data-anchor-team-id": execute.teamId,
    "data-anchor-root-reply-id": getReply().repliesToId ?? getReply().id,
  });

  return {
    anchors,
    get target() {
      return target;
    },
    get bodyAttributes() {
      return bodyAttributes;
    },
  };
};

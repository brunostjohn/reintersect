import type { TeamReactionRow, TextReactionTarget } from "./types.ts";
import { provideQuoteFlash, useQuoteFlashLanding } from "./quoteFlash.svelte.ts";
import { provideSelectionAnchor } from "./selectionAnchor.svelte.ts";
import { useTextReactionAnchors } from "./useTextReactionAnchors.svelte.ts";

interface PostTextReactionSource {
  id: string;
  teamId: string;
  reactions: readonly TeamReactionRow[];
}

export const usePostTextReactions = (getPost: () => PostTextReactionSource) => {
  provideSelectionAnchor();
  provideQuoteFlash();

  const target = $derived<TextReactionTarget>({
    kind: "post",
    id: getPost().id,
    postId: getPost().id,
    teamId: getPost().teamId,
    rootReplyId: null,
  });
  const anchors = useTextReactionAnchors(() => ({
    target,
    reactions: getPost().reactions,
  }));
  useQuoteFlashLanding(() => ({
    anchors,
    source: { kind: "post", id: getPost().id },
  }));

  return {
    anchors,
    get target() {
      return target;
    },
  };
};

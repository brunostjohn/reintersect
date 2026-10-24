import { conversationPath } from "@reintersect/effect/schema";
import { queries } from "@reintersect/zero";
import { conversationTitle } from "$lib/components/circleChat/rowLabels";
import { useZeroQuery } from "$lib/components/zero";

export const useNoteSource = (postId: () => string | null) => {
  const query = useZeroQuery(() => {
    const id = postId();

    return id === null ? undefined : queries.circleChat.relatedCard({ postId: id });
  });

  const card = $derived(!query.stale && query.current?.id === postId() ? query.current : undefined);
  const link = $derived(
    card?.team
      ? {
          href: conversationPath({ postId: card.id, teamSlug: card.team.slug }),
          title: conversationTitle(card.titleText),
        }
      : undefined,
  );
  const unavailable = $derived(
    !query.stale && card === undefined && (query.notFound || query.error !== undefined),
  );
  const reserved = $derived(postId() !== null && !unavailable);

  return {
    get link() {
      return link;
    },
    get reserved() {
      return reserved;
    },
  };
};

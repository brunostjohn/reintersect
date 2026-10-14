import { queries } from "@reintersect/zero";
import { useZeroQuery } from "$lib/components/zero";
import { conversationPublicLinkSource } from "./chatSources";
import { usePublicLink } from "./usePublicLink.svelte";

export interface ConversationPublicLinkTarget {
  readonly teamId: string;
  readonly postId: string;
}

export const useConversationPublicLink = (target: () => ConversationPublicLinkTarget) => {
  const cardQuery = useZeroQuery(() => queries.circleChat.conversation(target()));

  const card = $derived(cardQuery.current?.id === target().postId ? cardQuery.current : undefined);
  const source = $derived(card === undefined ? undefined : conversationPublicLinkSource(card));

  const publicLink = usePublicLink(() => source);

  const chipKind = $derived(publicLink.link?.shape === "outcome" ? "outcome" : "post");

  return {
    get source() {
      return source;
    },
    get shared() {
      return publicLink.link !== undefined;
    },
    get shareable() {
      return source !== undefined && publicLink.shareable;
    },
    get chipKind() {
      return chipKind;
    },
  };
};

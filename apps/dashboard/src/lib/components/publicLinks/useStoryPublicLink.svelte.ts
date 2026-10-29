import type { StoryLinkRow } from "./storySources";
import { queries } from "@reintersect/zero";
import { Option } from "effect";
import { useZeroQuery } from "$lib/components/zero";
import { storyPublicLinkSource } from "./storySources";
import { usePublicLink } from "./usePublicLink.svelte";

const chatIdOf = (story: StoryLinkRow | undefined) =>
  story?.audienceKind === "agentChat" ? story.audienceAgentConversationId : null;

export const useStoryPublicLink = (story: () => StoryLinkRow | undefined) => {
  const chatQuery = useZeroQuery(() => {
    const chatId = chatIdOf(story());

    return chatId === null ? undefined : queries.ai.conversation({ id: chatId });
  });

  const source = $derived.by(() => {
    const current = story();

    return current === undefined
      ? undefined
      : Option.getOrUndefined(storyPublicLinkSource({ story: current, chat: chatQuery.current }));
  });

  const publicLink = usePublicLink(() => source);

  const ownerSettled = $derived(
    chatIdOf(story()) === null ||
      chatQuery.current !== undefined ||
      chatQuery.complete ||
      chatQuery.error !== undefined,
  );
  const gateKnown = $derived(
    publicLink.gateReady ||
      publicLink.loadFailed ||
      (publicLink.flagResolved && !publicLink.visible),
  );
  const known = $derived.by(() => {
    if (story() === undefined) return false;

    return source === undefined ? ownerSettled : gateKnown;
  });

  return {
    get source() {
      return source;
    },
    get visible() {
      return publicLink.visible;
    },
    get known() {
      return known;
    },
    get shareable() {
      return source !== undefined && publicLink.shareable;
    },
  };
};

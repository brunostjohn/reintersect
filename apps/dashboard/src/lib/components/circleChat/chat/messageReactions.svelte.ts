import type { ChatReactions, MessageReactionSource } from "$lib/components/chatSurface/types";
import type { ChatMessageRow } from "$lib/components/circleChat/types";
import { getContext, setContext } from "svelte";
import { useChatInteraction } from "./chatInteraction.svelte";

const MESSAGE_REACTIONS_KEY = Symbol("message-reactions");

const createMessageReactions = () => useChatInteraction().surface.useReactions();

export const provideMessageReactions = () =>
  setContext(MESSAGE_REACTIONS_KEY, createMessageReactions());

export const useMessageReactions = (message: () => ChatMessageRow) => {
  const reactions =
    getContext<ChatReactions | undefined>(MESSAGE_REACTIONS_KEY) ?? createMessageReactions();
  const { removeAgent } = reactions;

  const react = (emoji: string, source: MessageReactionSource) => {
    reactions.react({ message: message(), emoji, source });
  };

  const unreact = (emoji: string) => {
    reactions.unreact({ message: message(), emoji });
  };

  return {
    react,
    unreact,
    removeAgent:
      removeAgent === undefined
        ? undefined
        : (emoji: string) => removeAgent({ message: message(), emoji }),
  };
};

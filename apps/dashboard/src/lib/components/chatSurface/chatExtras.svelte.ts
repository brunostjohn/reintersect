import type { ChatFollowUps, ChatPromises, ChatSurface } from "./types";
import { getContext, setContext } from "svelte";

const CHAT_EXTRAS_KEY = Symbol("chat-extras");

export interface ChatExtras {
  readonly promises: ChatPromises | undefined;
  readonly followUps: ChatFollowUps | undefined;
  readonly now: () => number;
  readonly has: (messageId: string) => boolean;
}

interface ChatExtrasOptions {
  readonly surface: ChatSurface;
  readonly now: () => number | undefined;
}

export const provideChatExtras = ({ surface, now }: ChatExtrasOptions) => {
  const clock = () => now() ?? Date.now();

  const promises = surface.usePromises?.({ now: clock });
  const followUps = surface.useFollowUps?.();

  return setContext<ChatExtras>(CHAT_EXTRAS_KEY, {
    promises,
    followUps,
    now: clock,
    has: (messageId) =>
      (promises?.forMessage(messageId).length ?? 0) > 0 ||
      followUps?.forMessage(messageId) !== undefined,
  });
};

export const useChatExtras = () => getContext<ChatExtras | undefined>(CHAT_EXTRAS_KEY);

export const useChatFollowUps = (surface: ChatSurface) =>
  useChatExtras()?.followUps ?? surface.useFollowUps?.();

import type { ChatFollowUps, ChatPromises, ChatSurface } from "./types";
import { getContext, setContext } from "svelte";
import {
  type ChatAppInvocations,
  useChatAppInvocations,
} from "$lib/components/circleChat/apps/invocations/chatAppInvocations.svelte";

const CHAT_EXTRAS_KEY = Symbol("chat-extras");

export interface ChatExtras {
  readonly promises: ChatPromises | undefined;
  readonly followUps: ChatFollowUps | undefined;
  readonly invocations: ChatAppInvocations;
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
  const invocations = useChatAppInvocations(() => {
    const target = surface.integrationTarget;

    if (target === undefined) return undefined;

    return target.kind === "circle"
      ? { teamId: target.circleId }
      : { partnerMemberId: target.memberId };
  });

  return setContext<ChatExtras>(CHAT_EXTRAS_KEY, {
    promises,
    followUps,
    invocations,
    now: clock,
    has: (messageId) =>
      (promises?.forMessage(messageId).length ?? 0) > 0 ||
      followUps?.forMessage(messageId) !== undefined ||
      invocations.forResult(messageId).length > 0,
  });
};

export const useChatExtras = () => getContext<ChatExtras | undefined>(CHAT_EXTRAS_KEY);

export const useChatFollowUps = (surface: ChatSurface) =>
  useChatExtras()?.followUps ?? surface.useFollowUps?.();

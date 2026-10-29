import { useQueryClient } from "@tanstack/svelte-query";
import { on } from "svelte/events";
import { useAuthContext } from "$lib/components/authGuard/context";
import { prefetchStoryProjection } from "./storyProjectionCache";

export const useStoryProjectionIntent = () => {
  const queryClient = useQueryClient();
  const auth = useAuthContext();

  return (storyId: string) => (element: HTMLElement) =>
    on(element, "pointerdown", (event) => {
      if (!event.isPrimary || event.button !== 0) return;

      void prefetchStoryProjection({ queryClient, memberId: auth.memberId, storyId });
    });
};

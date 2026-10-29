import { mutators, queries } from "@reintersect/zero";
import { storyChangedSinceMark } from "@reintersect/zero/helpers";
import { untrack } from "svelte";
import { on } from "svelte/events";
import { useAuthContext } from "$lib/components/authGuard/context";
import { useZero, useZeroMutation, useZeroQuery } from "$lib/components/zero";
import { useAppStartup } from "$lib/stores/appStartup.svelte";

interface StoryReadMarkOptions {
  readonly storyId: string;
  readonly known: () => boolean;
}

export const useStoryReadMark = ({ storyId, known }: StoryReadMarkOptions) => {
  const z = useZero();
  const auth = useAuthContext();
  const startup = useAppStartup();
  const readState = useZeroQuery(() => queries.stories.readState({ storyId }));
  const markRead = useZeroMutation(() => ({ mutator: mutators.stories.markRead }));

  let visible = $state(false);

  const showing = $derived(visible && known() && !startup?.pending);

  const markIfChanged = () => {
    const row = readState.current;

    if (!showing || row === undefined || !storyChangedSinceMark(row, auth.memberId)) return;

    z.tryMutate(mutators.stories.markRead({ storyId }));
  };

  $effect(() => {
    if (!showing) return;

    untrack(() => void markRead.mutate({ storyId }));
  });

  $effect(() => {
    const syncVisibility = () => {
      if (document.visibilityState !== "visible") markIfChanged();

      visible = document.visibilityState === "visible";
    };
    const offVisibility = on(document, "visibilitychange", syncVisibility);
    const offPageHide = on(window, "pagehide", markIfChanged);

    untrack(syncVisibility);

    return () => {
      offVisibility();
      offPageHide();
      untrack(markIfChanged);
    };
  });
};

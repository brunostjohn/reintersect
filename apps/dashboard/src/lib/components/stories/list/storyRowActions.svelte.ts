import { m } from "@reintersect/copy/messages";
import { mutators } from "@reintersect/zero";
import { useZeroMutation } from "$lib/components/zero";

interface StoryRowActionsOptions {
  readonly remove: (storyId: string) => void;
}

export const useStoryRowActions = ({ remove }: StoryRowActionsOptions) => {
  const dismiss = useZeroMutation(() => ({
    errorMessage: m.stories_dismiss_failed(),
    mutator: mutators.stories.dismiss,
    onSuccess: ({ storyId }) => remove(storyId),
  }));
  const restore = useZeroMutation(() => ({
    errorMessage: m.stories_restore_failed(),
    mutator: mutators.stories.restore,
    onSuccess: ({ storyId }) => remove(storyId),
  }));
  const retry = useZeroMutation(() => ({
    errorMessage: m.stories_thread_retry_failed(),
    mutator: mutators.stories.retryCompose,
  }));

  return {
    dismiss: (storyId: string) => void dismiss.mutate({ storyId }),
    restore: (storyId: string) => void restore.mutate({ storyId }),
    retry: (storyId: string) => void retry.mutate({ storyId }),
  };
};

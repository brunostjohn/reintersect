import { createId } from "@paralleldrive/cuid2";
import { NotificationKeys } from "@reintersect/effect/schema";
import { mutators } from "@reintersect/zero";
import { useZero, useZeroMutation } from "$lib/components/zero";
import { useIsIdle } from "$lib/stores/idle.svelte";
import { useNotificationRead } from "./useNotificationRead.svelte";
import { useWindowFocus } from "./useWindowFocus.svelte";

interface PostUnreadActivityPost {
  feedEvent: { activitySortPath: string | null } | null | undefined;
  id: string;
}

interface UsePostUnreadActivityOptions {
  post: PostUnreadActivityPost | undefined;
  postId: string;
}

interface PostUnreadActivityBoundary {
  activityId: string;
  postId: string;
}

const isSameBoundary = (
  left: PostUnreadActivityBoundary | undefined,
  right: PostUnreadActivityBoundary,
) => left?.postId === right.postId && left.activityId === right.activityId;

export const usePostUnreadActivity = (options: () => UsePostUnreadActivityOptions) => {
  const z = useZero();
  const focus = useWindowFocus();
  const idle = useIsIdle(60_000);
  const canRead = $derived(focus.value && !idle.current);

  useNotificationRead(() => (canRead ? NotificationKeys.post(options().postId) : undefined));

  let requested = $state<PostUnreadActivityBoundary>();
  let retried = $state<PostUnreadActivityBoundary>();
  const clearUnreadActivity = useZeroMutation(() => ({
    mutator: mutators.post.clearUnreadActivity,
    onError: ({ phase }, { postId, throughActivityId }) => {
      if (phase !== "client") return;

      const current = { activityId: throughActivityId, postId };
      if (!isSameBoundary(requested, current) || isSameBoundary(retried, current)) return;

      retried = current;
      requested = undefined;
    },
  }));

  $effect(() => {
    const { post, postId } = options();
    if (!(canRead && z.connected) || post?.id !== postId) return;

    const activityId = post.feedEvent?.activitySortPath;
    if (!activityId) return;

    const current = { activityId, postId };
    if (isSameBoundary(requested, current)) return;

    requested = current;
    void clearUnreadActivity.mutate({
      id: createId(),
      postId: current.postId,
      throughActivityId: current.activityId,
    });
  });
};

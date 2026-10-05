import { createId } from "@paralleldrive/cuid2";
import { NotificationKeys } from "@reintersect/effect/schema";
import { mutators } from "@reintersect/zero";
import { useZero, useZeroMutation } from "$lib/components/zero";
import { useCircleActivityVisitContext } from "$lib/stores/circleActivityVisit.svelte";
import { useIsIdle } from "$lib/stores/idle.svelte";
import { useNotificationRead } from "./useNotificationRead.svelte";
import { useWindowFocus } from "./useWindowFocus.svelte";

interface PostUnreadActivityPost {
  feedEvent: { activitySortPath: string | null } | null | undefined;
  id: string;
}

interface UsePostUnreadActivityOptions {
  circleSlug: string;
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
  const visit = useCircleActivityVisitContext();
  const focus = useWindowFocus();
  const idle = useIsIdle(60_000);
  const canRead = $derived(focus.value && !idle.current);

  useNotificationRead(() => (canRead ? NotificationKeys.post(options().postId) : undefined));

  let requested = $state.raw<PostUnreadActivityBoundary>();
  let retried = $state.raw<PostUnreadActivityBoundary>();

  const recover = (request: PostUnreadActivityBoundary) => {
    const { post, postId } = options();
    const currentActivityId = post?.feedEvent?.activitySortPath;
    if (
      !(canRead && z.connected) ||
      post?.id !== postId ||
      currentActivityId !== request.activityId ||
      requested !== request ||
      isSameBoundary(retried, request)
    ) {
      return;
    }

    retried = request;
    requested = undefined;
  };

  const clearUnreadActivity = useZeroMutation(() => {
    const request = requested;

    return {
      mutator: mutators.post.clearUnreadActivity,
      onError: ({ phase }, { postId, throughActivityId }) => {
        if (
          phase !== "client" ||
          request === undefined ||
          request.postId !== postId ||
          request.activityId !== throughActivityId
        ) {
          return;
        }
        recover(request);
      },
      onServerFailure: (_, { postId, throughActivityId }) => {
        if (
          request === undefined ||
          request.postId !== postId ||
          request.activityId !== throughActivityId
        ) {
          return;
        }
        recover(request);
      },
    };
  });

  $effect(() => {
    const { circleSlug, post, postId } = options();
    const activityId = post?.feedEvent?.activitySortPath;
    if (!(canRead && z.connected) || post?.id !== postId || !activityId) {
      requested = undefined;
      retried = undefined;
      return;
    }

    const current = { activityId, postId };
    if (isSameBoundary(requested, current)) return;

    visit.openPost({ circleSlug, postId, throughActivityId: activityId });
    requested = current;
    void clearUnreadActivity.mutate({
      id: createId(),
      postId: current.postId,
      throughActivityId: current.activityId,
    });
  });
};

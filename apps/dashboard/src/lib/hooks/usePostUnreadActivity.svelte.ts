import { createId } from "@paralleldrive/cuid2";
import { mutators } from "@reintersect/zero";
import { useZero } from "$lib/components/zero";
import { standardErrorHandler } from "$lib/utils";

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
  let requested = $state<PostUnreadActivityBoundary>();
  let retried = $state<PostUnreadActivityBoundary>();

  $effect(() => {
    const { post, postId } = options();
    if (post?.id !== postId) return;

    const activityId = post.feedEvent?.activitySortPath;
    if (!activityId) return;

    const current = { activityId, postId };
    if (isSameBoundary(requested, current)) return;

    requested = current;
    const { client, server } = z.mutate(
      mutators.post.clearUnreadActivity({
        id: createId(),
        postId: current.postId,
        throughActivityId: current.activityId,
      }),
    );

    const retryClientFailure = () => {
      if (!isSameBoundary(requested, current) || isSameBoundary(retried, current)) return;

      retried = current;
      requested = undefined;
    };

    void client.then((result) => {
      if (result.type === "error") retryClientFailure();
    }, retryClientFailure);
    void server.then(
      (result) => {
        if (result.type === "error") {
          standardErrorHandler("Failed to mark post activity as read", result.error);
        }
      },
      (error) => standardErrorHandler("Failed to mark post activity as read", error),
    );
  });
};

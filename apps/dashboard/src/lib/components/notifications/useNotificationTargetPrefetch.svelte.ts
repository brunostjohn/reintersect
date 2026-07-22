import { queries } from "@reintersect/zero";
import { usePrefetch } from "@reintersect/zero-svelte";
import { DASHBOARD_URL } from "$lib/constants";
import { resolveNotificationPrefetchTarget } from "./notificationTarget";

export const useNotificationTargetPrefetch = (getRedirectUrl: () => string | null | undefined) => {
  const target = $derived(resolveNotificationPrefetchTarget(getRedirectUrl(), DASHBOARD_URL));

  const _postPrefetch = usePrefetch(() => ({
    queries: target ? queries.posts.thisPost({ postId: target.postId }) : undefined,
  }));

  const _replyPrefetch = usePrefetch(() => ({
    queries: target?.replyId ? queries.replies.replyById({ id: target.replyId }) : undefined,
  }));
};

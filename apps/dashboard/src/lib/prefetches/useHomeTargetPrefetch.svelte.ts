import type { TTL } from "@reintersect/database/zero";
import type { HomeTarget } from "$lib/components/home/homeLines";
import { getInitialActivityNeedsYouQuery, queries } from "@reintersect/zero";
import { usePrefetch } from "@reintersect/zero-svelte";
import { activityEntryOf } from "$lib/components/activity/activityEntry";
import { useZeroQuery } from "$lib/components/zero";
import { useActivityEntryPrefetch } from "./useActivityEntryPrefetch.svelte";
import { useAgentConversationPrefetch } from "./useAgentConversationPrefetch.svelte";
import { useCircleChatPrefetch } from "./useCircleChatPrefetch.svelte";
import { usePostPrefetch } from "./usePostPrefetch.svelte";

interface HomeTargetPrefetchOptions {
  readonly target: HomeTarget;
  readonly ttl: TTL;
}

export const useHomeTargetPrefetch = (getOptions: () => HomeTargetPrefetchOptions) => {
  const options = $derived(getOptions());
  const ttl = $derived(options.ttl);
  const target = $derived(options.target);
  const conversation = $derived(target.kind === "conversation" ? target : undefined);
  const chatMessage = $derived(target.kind === "chatMessage" ? target : undefined);
  const subjectKey = $derived(target.kind === "activity" ? target.subjectKey : undefined);
  const subject = useZeroQuery(
    () => (subjectKey === undefined ? undefined : queries.activity.bySubject({ subjectKey })),
    () => ({ ttl }),
  );
  const subjectRow = $derived(
    subjectKey === undefined || subject.stale ? undefined : (subject.current ?? undefined),
  );

  usePrefetch(() => ({
    queries: subjectKey === undefined ? undefined : getInitialActivityNeedsYouQuery(),
    ttl,
  }));
  useActivityEntryPrefetch(() => ({
    entry: subjectRow === undefined ? undefined : activityEntryOf(subjectRow),
    ttl,
  }));
  usePostPrefetch(() => ({
    active: conversation !== undefined,
    postId: conversation?.postId,
    teamId: conversation?.teamId,
    replyId: conversation?.replyId,
    ttl,
  }));
  useCircleChatPrefetch(() => ({
    teamId: chatMessage?.teamId,
    messageId: chatMessage?.messageId,
    ttl,
  }));
  useAgentConversationPrefetch(() => ({
    id: target.kind === "agent" ? target.conversationId : undefined,
    ttl,
  }));
};

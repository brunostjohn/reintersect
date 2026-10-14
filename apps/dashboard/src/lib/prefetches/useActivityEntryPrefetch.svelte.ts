import type { TTL } from "@reintersect/database/zero";
import type { ActivityEntry } from "$lib/components/activity/types";
import { queries } from "@reintersect/zero";
import { usePrefetch } from "@reintersect/zero-svelte";
import { isOwnPromiseItem } from "$lib/components/activity/activityEntry";
import { useAgentConversationPrefetch } from "./useAgentConversationPrefetch.svelte";
import { useCircleChatViewPrefetch } from "./useCircleChatPrefetch.svelte";
import { useCirclePanePrefetch } from "./useCirclePanePrefetch.svelte";
import { useDmPrefetch } from "./useDmPrefetch.svelte";

interface ActivityEntryPrefetchOptions {
  readonly entry: ActivityEntry | undefined;
  readonly ttl?: TTL;
}

export const useActivityEntryPrefetch = (getOptions: () => ActivityEntryPrefetchOptions) => {
  const options = $derived(getOptions());
  const ttl = $derived(options.ttl);
  const entry = $derived(options.entry);
  const chatCircle = $derived(entry?.circle?.chat ? entry.circle : undefined);
  const panePostId = $derived(
    chatCircle !== undefined &&
      (entry?.subjectKind === "conversation" || entry?.subjectKind === "chatMessage")
      ? (entry.postId ?? undefined)
      : undefined,
  );
  const paneReplyId = $derived(
    entry?.subjectKind === "chatMessage" ? entry.subjectId : (entry?.target ?? undefined),
  );
  const chatMessageId = $derived(
    chatCircle !== undefined && panePostId === undefined && entry?.subjectKind === "chatMessage"
      ? entry.subjectId
      : undefined,
  );
  const hostCircle = $derived(
    panePostId !== undefined || chatMessageId !== undefined ? chatCircle : undefined,
  );
  const promiseId = $derived(entry && isOwnPromiseItem(entry) ? entry.subjectId : undefined);
  const dmPersonId = $derived(entry?.subjectKind === "dm" ? entry.subjectId : undefined);

  usePrefetch(() => ({
    queries: entry === undefined ? undefined : queries.activity.byId({ id: entry.id }),
    ttl,
  }));
  usePrefetch(() => ({
    queries:
      hostCircle === undefined
        ? undefined
        : queries.circles.meMember({ teamSlug: hostCircle.slug }),
    ttl,
  }));
  usePrefetch(() => ({
    queries:
      hostCircle === undefined
        ? undefined
        : queries.circles.thisCircle({ circleSlug: hostCircle.slug }),
    ttl,
  }));
  usePrefetch(() => ({
    queries:
      hostCircle === undefined ? undefined : queries.connect.forCircle({ teamId: hostCircle.id }),
    ttl,
  }));

  useCirclePanePrefetch(() => ({
    target:
      chatCircle === undefined || panePostId === undefined
        ? undefined
        : { teamId: chatCircle.id, postId: panePostId, replyId: paneReplyId },
    ttl,
  }));
  useCircleChatViewPrefetch(() => ({
    teamId: chatMessageId === undefined ? undefined : chatCircle?.id,
    messageId: chatMessageId,
    ttl,
  }));
  usePrefetch(() => ({
    queries: promiseId === undefined ? undefined : queries.dmExtras.promise({ id: promiseId }),
    ttl,
  }));
  useDmPrefetch(() => ({
    personId: dmPersonId,
    messageId: dmPersonId === undefined ? undefined : (entry?.target ?? undefined),
    ttl,
  }));
  useAgentConversationPrefetch(() => ({
    id: entry?.subjectKind === "agentChat" ? entry.subjectId : undefined,
    ttl,
  }));
};

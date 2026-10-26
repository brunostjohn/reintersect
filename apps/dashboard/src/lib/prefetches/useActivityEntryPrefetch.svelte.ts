import type { TTL } from "@reintersect/database/zero";
import type { ActivityEntry } from "$lib/components/activity/types";
import { queries } from "@reintersect/zero";
import { usePrefetch } from "@reintersect/zero-svelte";
import { feedPostOf } from "$lib/components/activity/activityHref";
import { useActivityPanePrefetch } from "./useActivityPanePrefetch.svelte";
import { useAgentConversationPrefetch } from "./useAgentConversationPrefetch.svelte";
import { useCircleChatViewPrefetch } from "./useCircleChatPrefetch.svelte";
import { useCirclePanePrefetch } from "./useCirclePanePrefetch.svelte";
import { useDmPrefetch } from "./useDmPrefetch.svelte";
import { usePostPrefetch } from "./usePostPrefetch.svelte";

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
  const feedPost = $derived(entry === undefined ? null : feedPostOf(entry));
  const hostCircle = $derived(
    panePostId !== undefined || chatMessageId !== undefined
      ? chatCircle
      : (feedPost?.circle ?? undefined),
  );
  const dmPersonId = $derived(entry?.subjectKind === "dm" ? entry.subjectId : undefined);

  usePrefetch(() => ({
    queries: entry === undefined ? undefined : queries.activity.row({ id: entry.id }),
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
  usePostPrefetch(() => ({
    active: feedPost !== null,
    postId: feedPost?.postId,
    teamId: feedPost?.circle.id,
    replyId: feedPost === null ? undefined : paneReplyId,
    includeAgentRuns: true,
    includeEntryData: true,
    ttl: ttl ?? "1m",
  }));
  useActivityPanePrefetch(() => ({ entry, ttl }));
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

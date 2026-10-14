import type { TTL } from "@reintersect/database/zero";
import {
  CONVERSATION_EVENTS_PAGE_SIZE,
  getConversationEventPageQuery,
  getInitialConversationEventPageQuery,
  queries,
} from "@reintersect/zero";
import { usePrefetch } from "@reintersect/zero-svelte";
import { useZeroQuery } from "$lib/components/zero";
import { useFeatureFlag } from "$lib/hooks/useFeatureFlag.svelte";
import { useCircleChatStreamPrefetch } from "./useCircleChatPrefetch.svelte";
import { useCirclePanePrefetch } from "./useCirclePanePrefetch.svelte";
import { INTENT_PREFETCH_TTL, usePrefetchIntent } from "./usePrefetchIntent.svelte";
import { useTeamChatSurface } from "./useTeamChatSurface.svelte";

interface PostPrefetchOptions {
  active: boolean;
  postId: string | undefined;
  teamId?: string;
  replyId?: string;
  includeAgentRuns?: boolean;
  includeEntryData?: boolean;
  ttl: TTL;
}

export const usePostPrefetch = (getOptions: () => PostPrefetchOptions) => {
  const calls = useFeatureFlag(
    () => "calls",
    () => ({ inDevValue: true, fallbackValue: false }),
  );
  const options = $derived(getOptions());
  const postId = $derived(options.active ? options.postId : undefined);
  usePrefetch(() => ({
    queries: postId === undefined ? undefined : queries.posts.thisPost({ postId }),
    ttl: options.ttl,
  }));
  const postQuery = useZeroQuery(
    () =>
      postId !== undefined && options.teamId === undefined
        ? queries.posts.thisPost({ postId })
        : undefined,
    () => ({ ttl: options.ttl }),
  );
  const target = $derived.by(() => {
    if (postId === undefined) return undefined;
    const teamId = options.teamId ?? (postQuery.stale ? undefined : postQuery.current?.teamId);
    if (teamId === undefined) return undefined;

    return { postId, teamId };
  });
  const surface = useTeamChatSurface(() => ({ teamId: target?.teamId, ttl: options.ttl }));
  const eventTarget = $derived(surface.state === "legacy" ? target : undefined);
  const paneTarget = $derived(surface.state === "chat" ? target : undefined);
  usePrefetch(() => ({
    queries:
      eventTarget && options.replyId === undefined
        ? getInitialConversationEventPageQuery(eventTarget)
        : undefined,
    ttl: options.ttl,
  }));

  const singleQuery = () =>
    eventTarget && options.replyId !== undefined
      ? queries.events.conversationEventByRowKey({
          postId: eventTarget.postId,
          teamId: eventTarget.teamId,
          rowKey: options.replyId,
        })
      : undefined;
  usePrefetch(() => ({ queries: singleQuery(), ttl: options.ttl }));
  const rowQuery = useZeroQuery(singleQuery, () => ({ ttl: options.ttl }));
  const window = $derived.by(() => {
    const row = rowQuery.current;
    if (eventTarget === undefined || options.replyId === undefined || rowQuery.stale || row == null)
      return undefined;

    return { ...eventTarget, start: { id: row.id, sortPath: row.sortPath } };
  });

  usePrefetch(() => ({
    queries: window
      ? getConversationEventPageQuery({
          ...window,
          dir: "backward",
          limit: Math.floor(CONVERSATION_EVENTS_PAGE_SIZE / 2),
        })
      : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries: window
      ? getConversationEventPageQuery({
          ...window,
          dir: "forward",
          limit: Math.floor(CONVERSATION_EVENTS_PAGE_SIZE / 2),
        })
      : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries:
      eventTarget && options.includeAgentRuns === true
        ? queries.ai.conversationsForPost(eventTarget)
        : undefined,
    ttl: options.ttl,
  }));
  const entryTarget = $derived(options.includeEntryData === true ? eventTarget : undefined);
  usePrefetch(() => ({
    queries: entryTarget
      ? queries.referenceContexts.forPost({ postId: entryTarget.postId })
      : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries: entryTarget ? queries.events.replyReferences(entryTarget) : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries: entryTarget ? queries.events.postReadWatermark(entryTarget) : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries: entryTarget ? queries.events.threadReadWatermarks(entryTarget) : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries: entryTarget && calls.flagValue ? queries.calls.forPost(entryTarget) : undefined,
    ttl: options.ttl,
  }));

  useCirclePanePrefetch(() => ({
    target: paneTarget && { ...paneTarget, replyId: options.replyId },
    ttl: options.ttl,
  }));
  useCircleChatStreamPrefetch(() => ({ teamId: paneTarget?.teamId, ttl: options.ttl }));
};

interface PostPrefetchIntentOptions extends Omit<PostPrefetchOptions, "active" | "ttl"> {
  enabled?: boolean;
  ttl?: TTL;
}

export const usePostPrefetchIntent = (getOptions: () => PostPrefetchIntentOptions) => {
  const intent = usePrefetchIntent();
  const active = $derived(intent.active);
  usePostPrefetch(() => {
    const options = getOptions();
    return {
      ...options,
      includeEntryData: options.includeEntryData ?? true,
      active: active && options.enabled !== false,
      ttl: options.ttl ?? INTENT_PREFETCH_TTL,
    };
  });

  return { intent: intent.attach };
};

import type { TTL } from "@reintersect/database/zero";
import type { CircleChatView } from "$lib/components/circleChat/shell/types";
import {
  APP_STREAM_LOG_PAGE_SIZE,
  CIRCLE_CHAT_PAGE_SIZE,
  CIRCLE_FILES_PAGE_SIZE,
  CONVERSATIONS_PAGE_SIZE,
  getAppStreamLogPageQuery,
  getCircleChatConversationsPageQuery,
  getCircleChatFilesPageQuery,
  getCircleChatStreamPageQuery,
  queries,
} from "@reintersect/zero";
import { usePrefetch } from "@reintersect/zero-svelte";
import { NEEDS_ME_COUNT_LIMIT } from "$lib/components/circleChat/shell/needsMe.svelte";
import { THIS_WEEK_COUNT_LIMIT } from "$lib/components/circleChat/shell/thisWeekCount";
import { reintersectClosedSince } from "$lib/components/dms/promises/promises";
import { useZeroQuery } from "$lib/components/zero";
import { permalinkIslandLimit } from "./permalinkIsland";

interface CircleChatStreamPrefetchOptions {
  readonly teamId: string | undefined;
  readonly messageId?: string;
  readonly ttl?: TTL;
}

interface CircleChatViewPrefetchOptions {
  readonly teamId: string | undefined;
  readonly view?: CircleChatView;
  readonly messageId?: string;
  readonly ttl?: TTL;
}

interface CircleChatPrefetchOptions {
  readonly teamId: string | undefined;
  readonly view?: CircleChatView;
  readonly messageId?: string;
  readonly ttl?: TTL;
}

export const useCircleChatStreamPrefetch = (getOptions: () => CircleChatStreamPrefetchOptions) => {
  const options = $derived(getOptions());
  const teamId = $derived(options.teamId);
  const messageId = $derived(teamId === undefined ? undefined : options.messageId);
  const landing = useZeroQuery(
    () =>
      teamId === undefined || messageId === undefined
        ? undefined
        : queries.circleChat.streamEntry({ teamId, key: messageId }),
    () => ({ ttl: options.ttl }),
  );
  const start = $derived(
    messageId === undefined || landing.stale || landing.current === undefined
      ? undefined
      : { id: landing.current.id },
  );

  usePrefetch(() => ({
    queries: teamId === undefined ? undefined : queries.circleChat.membership({ teamId }),
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries:
      teamId === undefined || messageId !== undefined
        ? undefined
        : getCircleChatStreamPageQuery({
            teamId,
            dir: "backward",
            limit: CIRCLE_CHAT_PAGE_SIZE,
            start: null,
          }),
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries:
      teamId === undefined || start === undefined
        ? undefined
        : getCircleChatStreamPageQuery({
            teamId,
            dir: "backward",
            limit: permalinkIslandLimit(CIRCLE_CHAT_PAGE_SIZE),
            start,
          }),
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries:
      teamId === undefined || start === undefined
        ? undefined
        : getCircleChatStreamPageQuery({
            teamId,
            dir: "forward",
            limit: permalinkIslandLimit(CIRCLE_CHAT_PAGE_SIZE),
            start,
          }),
    ttl: options.ttl,
  }));
};

export const useCircleChatViewPrefetch = (getOptions: () => CircleChatViewPrefetchOptions) => {
  const options = $derived(getOptions());
  const teamId = $derived(options.teamId);
  const view = $derived(teamId === undefined ? undefined : (options.view ?? "chat"));
  const ttl = $derived(options.ttl);
  const chatTeamId = $derived(view === "chat" ? teamId : undefined);
  const listsConversations = $derived(view === "conversations" || view === "table");
  const usesStatuses = $derived(listsConversations || view === "board");

  useCircleChatStreamPrefetch(() => ({ teamId: chatTeamId, messageId: options.messageId, ttl }));

  usePrefetch(() => ({
    queries:
      chatTeamId === undefined
        ? undefined
        : queries.circleChat.agreedNudges({ teamId: chatTeamId }),
    ttl,
  }));
  usePrefetch(() => ({
    queries:
      chatTeamId === undefined
        ? undefined
        : queries.dmExtras.circlePromises({ teamId: chatTeamId }),
    ttl,
  }));
  usePrefetch(() => ({
    queries:
      chatTeamId === undefined
        ? undefined
        : queries.dmExtras.circlePromisesClosedByReintersect({
            teamId: chatTeamId,
            sinceMs: reintersectClosedSince(Date.now()),
          }),
    ttl,
  }));
  usePrefetch(() => ({
    queries: chatTeamId === undefined ? undefined : queries.dmExtras.myFollowUps({}),
    ttl,
  }));

  usePrefetch(() => ({
    queries:
      teamId !== undefined && listsConversations
        ? getCircleChatConversationsPageQuery({
            teamId,
            tab: "all",
            dir: "backward",
            limit: CONVERSATIONS_PAGE_SIZE,
            start: null,
          })
        : undefined,
    ttl,
  }));
  usePrefetch(() => ({
    queries:
      teamId !== undefined && usesStatuses ? queries.circleChat.statuses({ teamId }) : undefined,
    ttl,
  }));
  usePrefetch(() => ({
    queries:
      teamId !== undefined && view === "board" ? queries.circleChat.board({ teamId }) : undefined,
    ttl,
  }));
  usePrefetch(() => ({
    queries:
      teamId !== undefined && view === "files"
        ? getCircleChatFilesPageQuery({
            teamId,
            dir: "backward",
            limit: CIRCLE_FILES_PAGE_SIZE,
            start: null,
          })
        : undefined,
    ttl,
  }));
  usePrefetch(() => ({
    queries:
      teamId !== undefined && view === "apps"
        ? queries.appStreams.forCircle({ teamId })
        : undefined,
    ttl,
  }));
  usePrefetch(() => ({
    queries:
      teamId !== undefined && view === "apps"
        ? getAppStreamLogPageQuery({
            teamId,
            dir: "backward",
            limit: APP_STREAM_LOG_PAGE_SIZE,
            start: null,
          })
        : undefined,
    ttl,
  }));
};

export const useCircleChatPrefetch = (getOptions: () => CircleChatPrefetchOptions) => {
  const options = $derived(getOptions());
  const teamId = $derived(options.teamId);
  const ttl = $derived(options.ttl);

  useCircleChatViewPrefetch(() => ({
    teamId,
    view: options.view,
    messageId: options.messageId,
    ttl,
  }));

  usePrefetch(() => ({
    queries: teamId === undefined ? undefined : queries.circleChat.membership({ teamId }),
    ttl,
  }));
  usePrefetch(() => ({
    queries: teamId === undefined ? undefined : queries.connect.forCircle({ teamId }),
    ttl,
  }));
  usePrefetch(() => ({
    queries:
      teamId === undefined
        ? undefined
        : getCircleChatConversationsPageQuery({
            teamId,
            tab: "needsMe",
            dir: "backward",
            limit: NEEDS_ME_COUNT_LIMIT,
            start: null,
          }),
    ttl,
  }));
  usePrefetch(() => ({
    queries:
      teamId === undefined
        ? undefined
        : getCircleChatConversationsPageQuery({
            teamId,
            tab: "all",
            dir: "backward",
            limit: THIS_WEEK_COUNT_LIMIT,
            start: null,
          }),
    ttl,
  }));
};

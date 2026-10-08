import type { ChatArchiveProvider } from "./types";
import { useQuery } from "@reintersect/database/zero/react";
import { queries, SLACK_ARCHIVE_PAGE_SIZE } from "@reintersect/zero";
import { Array } from "effect";
import { useGrowPagination } from "@/hooks/useGrowPagination";

interface ArchiveMessagesOptions {
  circleSlug: string;
  provider: ChatArchiveProvider;
  sourceChannelIds: ReadonlyArray<string> | undefined;
  messageId: string | undefined;
  enabled: boolean;
}

export const useArchiveMessages = ({
  circleSlug,
  provider,
  sourceChannelIds,
  messageId,
  enabled,
}: ArchiveMessagesOptions) => {
  const anchored = messageId !== undefined;
  const [target, targetDetails] = useQuery(
    enabled &&
      messageId !== undefined &&
      queries.chatArchive.messageById({ circleSlug, id: messageId }),
  );
  const cursor = target ? { id: target.id, createdAt: target.createdAt } : null;

  const latest = useGrowPagination({
    pageSize: SLACK_ARCHIVE_PAGE_SIZE,
    query: (limit) =>
      enabled &&
      !anchored &&
      queries.chatArchive.feed({ circleSlug, provider, sourceChannelIds, dir: "backward", limit }),
  });
  const older = useGrowPagination({
    pageSize: SLACK_ARCHIVE_PAGE_SIZE,
    query: (limit) =>
      enabled &&
      cursor !== null &&
      queries.chatArchive.feed({
        circleSlug,
        provider,
        sourceChannelIds,
        dir: "backward",
        limit,
        start: cursor,
      }),
  });
  const newer = useGrowPagination({
    pageSize: SLACK_ARCHIVE_PAGE_SIZE,
    query: (limit) =>
      enabled &&
      cursor !== null &&
      queries.chatArchive.feed({
        circleSlug,
        provider,
        sourceChannelIds,
        dir: "forward",
        limit,
        start: cursor,
      }),
  });

  const messages = target
    ? [...Array.reverse(older.rows ?? []), target, ...(newer.rows ?? [])]
    : Array.reverse(latest.rows ?? []);
  const anchoredDetails = target ? older.details : targetDetails;
  const details = anchored ? anchoredDetails : latest.details;

  const onStartReached = () => {
    if (target) {
      older.requestMore();
      return;
    }
    if (latest.online) latest.requestMore();
  };

  const onEndReached = () => {
    if (target) newer.requestMore();
  };

  return {
    details,
    loadingNewer: newer.growing,
    loadingOlder: target ? older.growing : latest.growing,
    messages,
    offline: latest.offline && details.type === "unknown" && messages.length === 0,
    onEndReached,
    onStartReached,
    targetIndex:
      target && older.details.type === "complete" ? (older.rows?.length ?? 0) : undefined,
    targetNotFound: anchored && targetDetails.type === "complete" && target === undefined,
  };
};

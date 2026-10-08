import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { useGrowPagination } from "@/hooks/useGrowPagination";

export const DM_BASE_PAGE_SIZE = 100;
const PAGE_SIZE = 50;

export const usePaginatedMessages = (partnerId: string | undefined, messageId?: string) => {
  const [targetMessage, targetDetails] = useQuery(
    partnerId && messageId
      ? queries.people.oneSingularMessage({ id: messageId, personId: partnerId })
      : undefined,
  );
  const targetCursor = targetMessage
    ? { id: targetMessage.id, createdAt: targetMessage.createdAt }
    : null;
  const {
    details: messagesDetails,
    growing: loadingOlder,
    offline,
    online,
    requestMore,
    rows,
  } = useGrowPagination({
    basePageSize: DM_BASE_PAGE_SIZE,
    pageSize: PAGE_SIZE,
    query: (limit) =>
      typeof partnerId === "string" &&
      !messageId &&
      queries.people.messagesPaginated({
        personId: partnerId,
        limit,
        start: null,
        dir: "backward",
      }),
  });

  const anchoredOlder = useGrowPagination({
    basePageSize: PAGE_SIZE,
    pageSize: PAGE_SIZE,
    query: (limit) =>
      typeof partnerId === "string" &&
      targetCursor !== null &&
      queries.people.messagesPaginated({
        personId: partnerId,
        limit,
        start: targetCursor,
        dir: "backward",
      }),
  });
  const anchoredNewer = useGrowPagination({
    basePageSize: PAGE_SIZE,
    pageSize: PAGE_SIZE,
    query: (limit) =>
      typeof partnerId === "string" &&
      targetCursor !== null &&
      queries.people.messagesPaginated({
        personId: partnerId,
        limit,
        start: targetCursor,
        dir: "forward",
      }),
  });

  const recentMessages = rows ? [...rows].reverse() : [];
  const anchoredMessages = targetMessage
    ? [
        ...(anchoredOlder.rows ? [...anchoredOlder.rows].reverse() : []),
        targetMessage,
        ...(anchoredNewer.rows ?? []),
      ]
    : [];
  const messages = targetMessage ? anchoredMessages : recentMessages;

  const handleStartReached = () => {
    if (targetMessage) {
      anchoredOlder.requestMore();
    } else if (online) {
      requestMore();
    }
  };
  const handleEndReached = () => {
    if (targetMessage) anchoredNewer.requestMore();
  };

  const activeDetails =
    (targetMessage && anchoredOlder.details) || (messageId && targetDetails) || messagesDetails;
  const showOfflineState = offline && activeDetails?.type === "unknown" && messages.length === 0;
  const showOfflineBanner = offline && messages.length > 0;

  return {
    handleStartReached,
    handleEndReached,
    loadingOlder: targetMessage ? anchoredOlder.growing : loadingOlder,
    loadingNewer: anchoredNewer.growing,
    messages,
    messagesDetails: activeDetails,
    targetMessage,
    targetDetails,
    targetNotFound: !!messageId && targetDetails?.type === "complete" && !targetMessage,
    targetIndex:
      targetMessage && anchoredOlder.details?.type === "complete"
        ? (anchoredOlder.rows?.length ?? 0)
        : undefined,
    showOfflineBanner,
    showOfflineState,
  };
};

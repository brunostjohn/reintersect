import type { CircleChatConversationRow } from "@reintersect/zero";
import type { CircleViewScope } from "@/components/circleChat/views/shared/CircleViewPane";
import type { TableItem } from "./tableItem";
import { useQuery } from "@reintersect/database/zero/react";
import { CONVERSATIONS_PAGE_SIZE, queries } from "@reintersect/zero";
import { Array, Option } from "effect";
import { useMemo, useState } from "react";
import { circleStatusOption } from "@/components/chat/model/cardRows";
import { isConversationsFiltered } from "@/components/circleChat/views/conversations/conversationsFilters";
import { useConversationsFilters } from "@/components/circleChat/views/conversations/useConversationsFilters";
import { rowItemCache } from "@/components/circleChat/views/shared/rowItemCache";
import { useConversationPages } from "@/components/circleChat/views/shared/useConversationPages";
import { useViewClock } from "@/components/circleChat/views/shared/useViewClock";
import { useMyMemberId } from "@/lib/member";
import { tableItem } from "./tableItem";
import { tableListArgs } from "./tableListArgs";
import { DEFAULT_TABLE_SORT, sortTableItems, tableServerOrder } from "./tableSort";

export const CONVERSATION_TABLE_LIMIT_MAX = 500;

export type TableLoadState = "ready" | "loading" | "error" | "noMatch" | "empty";

export const useConversationTable = ({ teamId, teamSlug }: CircleViewScope) => {
  const viewerId = useMyMemberId();
  const search = useConversationsFilters();
  const filters = { ...search.filters, tab: "all" as const };
  const [sort, setSort] = useState(DEFAULT_TABLE_SORT);
  const [itemOf] = useState(() => rowItemCache<CircleChatConversationRow, TableItem>());
  const [statusRows] = useQuery(queries.circleChat.statuses({ teamId }));
  const paged = Option.isSome(tableServerOrder(sort));
  const pages = useConversationPages({
    args: tableListArgs({ teamId, filters, sort }),
    pageSize: paged ? CONVERSATIONS_PAGE_SIZE : CONVERSATION_TABLE_LIMIT_MAX,
    paged,
  });
  const now = useViewClock(pages.rows);
  const items = useMemo(() => {
    const key = `${viewerId}:${teamSlug}:${now}`;
    const mapped = Array.map(pages.rows, (row) =>
      itemOf({ row, key, build: (source) => tableItem(source, { viewerId, teamSlug, now }) }),
    );

    return paged ? mapped : sortTableItems(mapped, sort);
  }, [itemOf, pages.rows, viewerId, teamSlug, now, paged, sort]);
  const filtered = isConversationsFiltered(filters);

  const loadState = (): TableLoadState => {
    if (pages.rows.length > 0) return "ready";
    if (pages.failed) return "error";
    if (!pages.settled) return "loading";

    return filtered ? "noMatch" : "empty";
  };

  return {
    ...search,
    filters,
    filtered,
    sort,
    setSort,
    statuses: Array.map(statusRows, circleStatusOption),
    items,
    now,
    loadState: loadState(),
    loadingMore: pages.loadingMore,
    capped: !paged && pages.capped,
    requestMore: pages.requestMore,
    retry: pages.retry,
  };
};

export type ConversationTable = ReturnType<typeof useConversationTable>;

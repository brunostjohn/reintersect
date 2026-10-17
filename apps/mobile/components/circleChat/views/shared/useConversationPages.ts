import type { ConversationsPageArgs } from "@/components/circleChat/views/circleViewQueries";
import { useQuery } from "@reintersect/database/zero/react";
import { useState } from "react";
import { conversationsPageQuery } from "@/components/circleChat/views/circleViewQueries";

interface ConversationPagesOptions {
  readonly args: ConversationsPageArgs;
  readonly pageSize: number;
  readonly paged?: boolean;
}

interface PagedLimit {
  readonly key: string;
  readonly limit: number;
}

export const useConversationPages = ({
  args,
  pageSize,
  paged = true,
}: ConversationPagesOptions) => {
  const key = JSON.stringify(args);
  const [grown, setGrown] = useState<PagedLimit>({ key, limit: pageSize });
  const limit = grown.key === key ? grown.limit : pageSize;
  const [rows, details] = useQuery(conversationsPageQuery({ args, limit }));
  const settled = details.type === "complete";
  const exhausted = settled && rows.length < limit;

  const requestMore = () => {
    if (!(paged && settled) || exhausted) return;

    setGrown({ key, limit: limit + pageSize });
  };

  const retry = () => {
    if (details.type === "error") details.retry();
  };

  return {
    rows,
    settled,
    failed: details.type === "error",
    empty: settled && rows.length === 0,
    capped: settled && rows.length >= limit,
    loadingMore: paged && !settled && limit > pageSize,
    requestMore,
    retry,
  };
};

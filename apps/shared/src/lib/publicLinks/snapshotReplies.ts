import type { ViewReplyPage } from "@reintersect/connect-svelte/types";
import type { InfiniteData } from "@tanstack/svelte-query";
import { infiniteQueryOptions, skipToken } from "@tanstack/svelte-query";
import { Array } from "effect";

export interface SnapshotRepliesOptions {
  readonly token: string;
  readonly replies: ViewReplyPage | null;
  readonly replyId: string | null;
}

export const snapshotRepliesQuery = ({ token, replies, replyId }: SnapshotRepliesOptions) =>
  infiniteQueryOptions<
    ViewReplyPage,
    unknown,
    InfiniteData<ViewReplyPage>,
    ReadonlyArray<string>,
    null
  >({
    queryKey: ["public-link", token, "replies"],
    queryFn: skipToken,
    initialPageParam: null,
    initialData: replies === null ? undefined : { pages: [replies], pageParams: [null] },
    staleTime: Number.POSITIVE_INFINITY,
    getNextPageParam: () => undefined,
    getPreviousPageParam: () => undefined,
    select: ({ pages, pageParams }) => ({
      pageParams,
      pages: Array.map(pages, (current) => ({
        ...current,
        anchorId: Array.some(current.items, ({ id }) => id === replyId) ? replyId : null,
      })),
    }),
  });

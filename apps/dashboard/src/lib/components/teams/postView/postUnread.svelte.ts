import type { PostUnreadStateOptions, UnreadReplyRef } from "$lib/components/teams/postView/types";
import { decodeUlidTime } from "@reintersect/database/ulid";
import { queries } from "@reintersect/zero";
import { getContext, setContext } from "svelte";
import { PostUnreadState } from "$lib/components/teams/postView/postUnreadState.svelte";
import { useZeroQuery } from "$lib/components/zero";

const POST_UNREAD_CTX = Symbol("postUnread");

interface PostUnreadOptions {
  postId: string;
  teamId: string;
  viewport: PostUnreadStateOptions["viewport"];
  viewportPosition: PostUnreadStateOptions["viewportPosition"];
}

export const providePostUnread = (options: () => PostUnreadOptions) => {
  let initialized = $state(false);
  const refs = useZeroQuery(() =>
    queries.events.replyReferences({
      postId: options().postId,
      teamId: options().teamId,
    }),
  );
  const post = useZeroQuery(
    () =>
      initialized
        ? undefined
        : queries.events.postReadWatermark({
            postId: options().postId,
            teamId: options().teamId,
          }),
    { ttl: "none" },
  );
  const threads = useZeroQuery(
    () =>
      initialized
        ? undefined
        : queries.events.threadReadWatermarks({
            postId: options().postId,
            teamId: options().teamId,
          }),
    { ttl: "none" },
  );
  const references = $derived<UnreadReplyRef[]>(
    (refs.current ?? []).flatMap((event) =>
      event.replyId === null
        ? []
        : [
            {
              eventId: event.id,
              sortPath: event.sortPath,
              replyId: event.replyId,
              parentReplyId: event.parent?.replyId ?? null,
              createdAt: decodeUlidTime(event.id),
            },
          ],
    ),
  );

  const state = new PostUnreadState({
    get ready() {
      return refs.complete && (initialized || (post.complete && threads.complete));
    },
    get refs() {
      return references;
    },
    get postTime() {
      return post.current?.lastSeenReplyTime;
    },
    get threads() {
      return threads.current ?? [];
    },
    get viewport() {
      return options().viewport;
    },
    get viewportPosition() {
      return options().viewportPosition;
    },
  });

  $effect(() => {
    if (state.initialized) initialized = true;
  });

  return setContext(POST_UNREAD_CTX, state);
};

export const usePostUnread = () => getContext<PostUnreadState>(POST_UNREAD_CTX);

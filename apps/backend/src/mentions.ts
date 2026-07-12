import type { JSONContent } from "@tiptap/core";
import {
  MAX_MENTION_RECIPIENTS,
  MENTION_SCHEDULING_CONCURRENCY,
  Notifications,
} from "@reintersect/background-jobs";
import { getMentionedPersonIds } from "@reintersect/tiptap/isomorphic/contentHelpers";
import { Effect } from "effect";

interface ForEachMentionedPersonOptions {
  sourceType: "post" | "comment" | "message";
  sourceId: string;
  contents: JSONContent[];
}

const forEachMentionedPerson = Effect.fn("mentions.forEachMentionedPerson")(function* <A, E, R>(
  { sourceType, sourceId, contents }: ForEachMentionedPersonOptions,
  notifyPerson: (notify: Notifications, mentionedMemberId: string) => Effect.Effect<A, E, R>,
) {
  const mentionedMemberIds = getMentionedPersonIds(...contents).slice(0, MAX_MENTION_RECIPIENTS);
  if (mentionedMemberIds.length === 0) return;

  const notify = yield* Notifications;
  yield* Effect.annotateCurrentSpan({ sourceType, sourceId, mentionedMemberIds });
  yield* Effect.forEach(
    mentionedMemberIds,
    (mentionedMemberId) => notifyPerson(notify, mentionedMemberId),
    {
      concurrency: MENTION_SCHEDULING_CONCURRENCY,
      discard: true,
    },
  );
});

export const notifyPeopleMentionedInPost = Effect.fn("mentions.notifyPeopleMentionedInPost")(
  function* (postId: string, actorId: string, ...contents: JSONContent[]) {
    yield* forEachMentionedPerson(
      { sourceType: "post", sourceId: postId, contents },
      (notify, mentionedMemberId) =>
        notify("person-mentioned-in-post", {
          payload: { postId, mentionedMemberId },
          actorId,
          idempotencyKey: `post-${postId}-${mentionedMemberId}`,
        }),
    );
  },
);

export const notifyPeopleMentionedInComment = Effect.fn("mentions.notifyPeopleMentionedInComment")(
  function* (commentId: string, actorId: string, ...contents: JSONContent[]) {
    yield* forEachMentionedPerson(
      { sourceType: "comment", sourceId: commentId, contents },
      (notify, mentionedMemberId) =>
        notify("person-mentioned-in-comment", {
          payload: { commentId, mentionedMemberId },
          actorId,
          idempotencyKey: `comment-${commentId}-${mentionedMemberId}`,
        }),
    );
  },
);

export const notifyPeopleMentionedInMessage = Effect.fn("mentions.notifyPeopleMentionedInMessage")(
  function* (messageId: string, actorId: string, ...contents: JSONContent[]) {
    yield* forEachMentionedPerson(
      { sourceType: "message", sourceId: messageId, contents },
      (notify, mentionedMemberId) =>
        notify("person-mentioned-in-message", {
          payload: { messageId, mentionedMemberId },
          actorId,
          idempotencyKey: `message-${messageId}-${mentionedMemberId}`,
        }),
    );
  },
);

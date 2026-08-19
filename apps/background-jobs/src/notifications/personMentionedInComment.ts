import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { formatReplyPermalinkHash } from "@reintersect/effect/schema";
import { S3Service } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Effect } from "effect";
import { PersonMentionedInCommentPayload } from "#exports/mentionNotifications";
import { createNotification } from "#lib/notifications/index";
import { loadMentionPeople } from "#notifications/personMentioned.shared";
import { summarizePersonMention } from "#notifications/personMentioned.utils";
import { NotificationKeys } from "#notifications/utils";

interface ResolveCommentMentionRecipientsOptions {
  commentId: string;
  mentionedMemberId: string;
  actorId?: string;
}

export const resolveCommentMentionRecipients = Effect.fn(
  "PersonMentionedInCommentNotification.resolveRecipients",
)(function* ({ commentId, mentionedMemberId, actorId }: ResolveCommentMentionRecipientsOptions) {
  if (mentionedMemberId === actorId) return [];
  const db = yield* PrismaService;
  const teamMember = yield* db.teamMember.findFirst({
    where: {
      memberId: mentionedMemberId,
      disabled: false,
      member: { deactivated: false },
      team: {
        posts: { some: { comments: { some: { id: commentId, authorId: actorId } } } },
      },
    },
    select: { memberId: true },
  });
  return teamMember ? [mentionedMemberId] : [];
});

export const PersonMentionedInCommentNotification = createNotification({
  id: "person-mentioned-in-comment",
  payload: PersonMentionedInCommentPayload,
  membersToNotify: Effect.fn("PersonMentionedInCommentNotification.membersToNotify")(function* (
    payload,
    { actorId },
  ) {
    return yield* resolveCommentMentionRecipients({ ...payload, actorId });
  }),
  create: Effect.fn("PersonMentionedInCommentNotification.create")(function* (
    { commentId, mentionedMemberId },
    { actorId },
  ) {
    const db = yield* PrismaService;
    const { getFileIfKey } = yield* S3Service;

    const { actor, recipient } = yield* loadMentionPeople({ actorId, mentionedMemberId });
    const post = yield* db.teamMessageBoardPost.findFirstOrThrow({
      where: { comments: { some: { id: commentId, authorId: actorId } } },
      include: {
        team: true,
        comments: { where: { id: commentId }, select: { content: true, repliesToId: true } },
      },
    });
    const [comment] = post.comments;
    if (!comment) return yield* Effect.dieMessage(`Comment ${commentId} was not loaded`);
    const postTitle = yield* convertToPlainText("title", post.title as JSONContent);
    const body = yield* summarizePersonMention({
      actor,
      recipient,
      sourceContent: comment.content as JSONContent,
      sourceType: "comment",
      postTitle,
      team: post.team,
    });
    const redirectUrl = `${appUrl}/circles/${post.team.slug}/conversation/${post.id}${formatReplyPermalinkHash(
      {
        parentReplyId: comment.repliesToId,
        replyId: commentId,
      },
    )}`;
    return {
      tags: ["circles", "posts", "mentions"],
      deleteKeys: [
        NotificationKeys.team(post.team.id),
        NotificationKeys.post(post.id),
        NotificationKeys.reply(commentId),
      ],
      readKeys: [NotificationKeys.post(post.id)],
      subject: `${actor.user.firstName} mentioned you in a reply to “${postTitle}”`,
      body,
      avatar: yield* getFileIfKey({ key: actor.user.image }),
      data: {
        circleId: post.team.id,
        postId: post.id,
        replyId: commentId,
        workflow: "person-mentioned",
        tags: ["circles", "posts", "mentions"],
      },
      redirectUrl,
    };
  }),
});

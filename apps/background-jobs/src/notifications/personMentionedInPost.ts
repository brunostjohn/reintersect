import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { getConversationPermalink } from "@reintersect/effect/schema";
import { S3Service } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Effect } from "effect";
import { PersonMentionedInPostPayload } from "#exports/mentionNotifications";
import { createNotification } from "#lib/notifications/index";
import { loadMentionPeople } from "#notifications/personMentioned.shared";
import { summarizePersonMention } from "#notifications/personMentioned.utils";
import { NotificationKeys } from "#notifications/utils";

interface ResolvePostMentionRecipientsOptions {
  postId: string;
  mentionedMemberId: string;
  actorId?: string;
}

export const resolvePostMentionRecipients = Effect.fn(
  "PersonMentionedInPostNotification.resolveRecipients",
)(function* ({ postId, mentionedMemberId, actorId }: ResolvePostMentionRecipientsOptions) {
  if (mentionedMemberId === actorId) return [];
  const db = yield* PrismaService;
  const teamMember = yield* db.teamMember.findFirst({
    where: {
      memberId: mentionedMemberId,
      disabled: false,
      member: { deactivated: false },
      team: { posts: { some: { id: postId, authorId: actorId } } },
    },
    select: { memberId: true },
  });
  return teamMember ? [mentionedMemberId] : [];
});

export const PersonMentionedInPostNotification = createNotification({
  id: "person-mentioned-in-post",
  payload: PersonMentionedInPostPayload,
  membersToNotify: Effect.fn("PersonMentionedInPostNotification.membersToNotify")(function* (
    payload,
    { actorId },
  ) {
    return yield* resolvePostMentionRecipients({ ...payload, actorId });
  }),
  create: Effect.fn("PersonMentionedInPostNotification.create")(function* (
    { postId, mentionedMemberId },
    { actorId },
  ) {
    const db = yield* PrismaService;
    const { getFileIfKey } = yield* S3Service;

    const { actor, recipient } = yield* loadMentionPeople({ actorId, mentionedMemberId });
    const post = yield* db.teamMessageBoardPost.findFirstOrThrow({
      where: { id: postId, authorId: actorId },
      include: { team: true },
    });
    const postTitle = yield* convertToPlainText("title", post.title as JSONContent);
    const body = yield* summarizePersonMention({
      actor,
      recipient,
      sourceContent: post.content as JSONContent,
      sourceType: "post",
      postTitle,
      team: post.team,
    });
    return {
      tags: ["circles", "posts", "mentions"],
      deleteKeys: [NotificationKeys.team(post.team.id), NotificationKeys.post(post.id)],
      readKeys: [NotificationKeys.post(post.id)],
      subject: `${actor.user.firstName} mentioned you in “${postTitle}”`,
      body,
      avatar: yield* getFileIfKey({ key: actor.user.image }),
      data: {
        circleId: post.team.id,
        postId: post.id,
        workflow: "person-mentioned",
        tags: ["circles", "posts", "mentions"],
      },
      redirectUrl: getConversationPermalink({
        origin: appUrl,
        postId: post.id,
        teamSlug: post.team.slug,
      }),
    };
  }),
});

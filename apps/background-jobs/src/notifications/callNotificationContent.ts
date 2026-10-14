import { PrismaService } from "@reintersect/database";
import { circleCallOf } from "@reintersect/effect/calls";
import { Effect, Option } from "effect";
import { callConversationTitle, callPermalink } from "#calls/display";

export const CALL_NOTIFICATION_TAGS = ["circles", "calls"];

export const loadCallNotificationContent = Effect.fn("CallNotification.loadContent")(function* (
  callId: string,
) {
  const db = yield* PrismaService;

  const found = yield* db.call.findUnique({
    where: { id: callId },
    include: {
      post: { select: { id: true, title: true, aiGeneratedTitle: true } },
      team: { select: { id: true, name: true, emoji: true, slug: true } },
      createdBy: { include: { user: true } },
    },
  });
  const circleCall = Option.flatMap(Option.fromNullable(found), circleCallOf);

  if (Option.isNone(circleCall)) return Option.none();

  const call = circleCall.value;

  const conversationTitle = yield* callConversationTitle(call.post);
  const callTitle = call.title?.trim() || undefined;

  return Option.some({
    call,
    callTitle,
    conversationTitle,
    data: {
      callId,
      postId: call.postId,
      circleId: call.team.id,
      circleName: call.team.name,
      circleEmoji: call.team.emoji,
      tags: CALL_NOTIFICATION_TAGS,
    },
    redirectUrl: callPermalink({ callId, postId: call.postId, teamSlug: call.team.slug }),
  });
});

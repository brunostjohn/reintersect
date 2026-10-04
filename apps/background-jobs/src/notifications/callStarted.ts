import { PrismaService } from "@reintersect/database";
import { externalDisplayName } from "@reintersect/effect/calls";
import { S3Service } from "@reintersect/effect/services";
import { Array, Effect, Match, Option, Schema } from "effect";
import { createNotification } from "#lib/notifications/index";
import {
  CALL_NOTIFICATION_TAGS,
  loadCallNotificationContent,
} from "#notifications/callNotificationContent";
import {
  resolveCallConversationRecipients,
  resolveInvitedCallRecipients,
} from "#notifications/callRecipients";
import { NotificationKeys } from "#notifications/utils";

export const CallStartedNotification = createNotification({
  id: "call-started",
  payload: Schema.Struct({
    callId: Schema.String,
    startedByMemberId: Schema.optional(Schema.String),
    startedByActorId: Schema.optional(Schema.String),
    excludedMemberIds: Schema.optionalWith(Schema.Array(Schema.String), { default: () => [] }),
    invitedMemberIds: Schema.optional(Schema.Array(Schema.String)),
  }),
  membersToNotify: ({ callId, excludedMemberIds, invitedMemberIds }, { actorId }) =>
    Option.match(Option.fromNullable(invitedMemberIds), {
      onNone: () => resolveCallConversationRecipients({ actorId, callId, excludedMemberIds }),
      onSome: (invited) =>
        resolveInvitedCallRecipients({
          callId,
          creator: "include",
          excludedMemberIds: Array.appendAll(
            excludedMemberIds,
            Option.toArray(Option.fromNullable(actorId)),
          ),
        }).pipe(Effect.map((members) => Array.intersection(members, invited))),
    }),
  create: Effect.fn("CallStartedNotification.create")(function* ({
    callId,
    startedByMemberId,
    startedByActorId,
    invitedMemberIds,
  }) {
    const db = yield* PrismaService;
    const { getFileIfKey } = yield* S3Service;

    const content = yield* loadCallNotificationContent(callId);
    if (Option.isNone(content) || content.value.call.status !== "live") return;

    const { call, callTitle, conversationTitle, data, redirectUrl } = content.value;
    const memberStarter = yield* Option.match(Option.fromNullable(startedByMemberId), {
      onNone: () => Effect.succeedNone,
      onSome: (memberId) =>
        db.member
          .findUnique({
            where: { id: memberId },
            select: { user: { select: { firstName: true, image: true } } },
          })
          .pipe(Effect.map((member) => Option.fromNullable(member?.user))),
    });
    const externalStarter = yield* Option.match(Option.fromNullable(startedByActorId), {
      onNone: () => Effect.succeedNone,
      onSome: (actorId) =>
        db.actor
          .findUnique({
            where: { id: actorId },
            select: { displayName: true, externalWorkspaceName: true },
          })
          .pipe(Effect.map(Option.fromNullable)),
    });
    const starterUser = Option.getOrElse(memberStarter, () => call.createdBy.user);
    const starterName = Option.match(externalStarter, {
      onNone: () => starterUser.firstName?.trim() || "Someone",
      onSome: ({ displayName, externalWorkspaceName }) =>
        externalDisplayName({
          name: displayName?.trim() || "Someone",
          workspaceName: externalWorkspaceName,
        }),
    });
    const avatar = yield* getFileIfKey({ key: starterUser.image }).pipe(
      Effect.when(() => Option.isNone(externalStarter)),
      Effect.map(Option.getOrUndefined),
    );

    return {
      tags: CALL_NOTIFICATION_TAGS,
      deleteKeys: [
        NotificationKeys.team(call.team.id),
        NotificationKeys.post(call.postId),
        NotificationKeys.call(callId),
      ],
      readKeys: [NotificationKeys.post(call.postId), NotificationKeys.call(callId)],
      subject: Match.value({ invited: invitedMemberIds !== undefined, callTitle }).pipe(
        Match.when(
          { invited: true, callTitle: Match.string },
          ({ callTitle: title }) => `${starterName} invited you to “${title}”, happening now`,
        ),
        Match.when({ invited: true }, () => `${starterName} invited you to a call happening now`),
        Match.when(
          { callTitle: Match.string },
          ({ callTitle: title }) =>
            `${starterName} started “${title}” in ${call.team.emoji}${call.team.name}.`,
        ),
        Match.orElse(() => `${starterName} started a call in ${call.team.emoji}${call.team.name}.`),
      ),
      body: conversationTitle,
      avatar,
      data: { ...data, workflow: "call-started" },
      redirectUrl,
    };
  }),
});

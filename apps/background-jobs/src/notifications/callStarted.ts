import { PrismaService } from "@reintersect/database";
import { externalDisplayName } from "@reintersect/effect/calls";
import { S3Service } from "@reintersect/effect/services";
import { Array, Effect, Match, Option, Schema } from "effect";
import { callStartedSignals } from "#activity/signals/calls";
import { formatCallTime } from "#calls/display";
import { createNotification } from "#lib/notifications/index";
import {
  CALL_NOTIFICATION_TAGS,
  loadCallNotificationContent,
} from "#notifications/callNotificationContent";
import {
  resolveCallConversationRecipients,
  resolveInvitedCallRecipients,
  resolvePlannedPairPartner,
} from "#notifications/callRecipients";
import { loadPairCallContent } from "#notifications/pairCallContent";
import { NotificationKeys } from "#notifications/utils";

interface PairCallStartedOptions {
  readonly callId: string;
  readonly startedByMemberId: string | undefined;
}

const pairCallStarted = Effect.fn("CallStartedNotification.pair")(function* ({
  callId,
  startedByMemberId,
}: PairCallStartedOptions) {
  const content = yield* Effect.transposeMapOption(
    Option.fromNullable(startedByMemberId),
    (memberId) => loadPairCallContent({ callId, memberId, memberIs: "partner" }),
  ).pipe(Effect.map(Option.flatten));

  if (Option.isNone(content)) return;

  const { call, callTitle, partner, timeZone, avatar, tags, deleteKeys, readKeys, data } =
    content.value;

  if (call.status !== "live" || call.scheduledFor === null) return;

  const starterName = partner.firstName?.trim() || partner.name;

  return {
    tags,
    deleteKeys,
    readKeys,
    subject: callTitle
      ? `${starterName} started “${callTitle}”`
      : `${starterName} started your call`,
    body: `Planned for ${formatCallTime({ at: call.scheduledFor, timeZone })}.`,
    avatar,
    data: {
      ...data,
      workflow: "call-started",
      actor: { id: partner.id, firstName: partner.firstName, lastName: partner.lastName },
    },
    redirectUrl: content.value.redirectUrl,
  };
});

export const CallStartedNotification = createNotification({
  id: "call-started",
  activity: callStartedSignals,
  payload: Schema.Struct({
    callId: Schema.String,
    startedByMemberId: Schema.optional(Schema.String),
    startedByActorId: Schema.optional(Schema.String),
    excludedMemberIds: Schema.optionalWith(Schema.Array(Schema.String), { default: () => [] }),
    invitedMemberIds: Schema.optional(Schema.Array(Schema.String)),
  }),
  membersToNotify: ({ callId, excludedMemberIds, invitedMemberIds }, { actorId }) =>
    Option.match(Option.fromNullable(invitedMemberIds), {
      onNone: () =>
        resolveCallConversationRecipients({ actorId, callId, excludedMemberIds }).pipe(
          Effect.flatMap((members) =>
            Array.isNonEmptyArray(members)
              ? Effect.succeed(members)
              : resolvePlannedPairPartner({ actorId, callId }),
          ),
        ),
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

    if (Option.isNone(content)) return yield* pairCallStarted({ callId, startedByMemberId });
    if (content.value.call.status !== "live") return;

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
        Match.when(
          { invited: true },
          () => `${starterName} invited you to a meeting happening now`,
        ),
        Match.when(
          { callTitle: Match.string },
          ({ callTitle: title }) =>
            `${starterName} started “${title}” in ${call.team.emoji}${call.team.name}.`,
        ),
        Match.orElse(
          () => `${starterName} started a meeting in ${call.team.emoji}${call.team.name}.`,
        ),
      ),
      body: conversationTitle,
      avatar,
      data: { ...data, workflow: "call-started" },
      redirectUrl,
    };
  }),
});

import { PrismaService } from "@reintersect/database";
import { dmPartnerOf } from "@reintersect/effect/calls";
import { dmCallPath } from "@reintersect/effect/schema";
import { S3Service } from "@reintersect/effect/services";
import { appUrl, userDisplayName } from "@reintersect/effect/utils";
import { Array, Effect, Option } from "effect";
import { notificationAvatarKey } from "#notifications/avatarKey";
import { DM_CALL_NOTIFICATION_TAGS } from "#notifications/callRinging";
import { NotificationKeys } from "#notifications/utils";

const PAIR_CALL_SELECT = {
  id: true,
  status: true,
  scheduledFor: true,
  scheduleSequence: true,
  timeZone: true,
  title: true,
  dmMemberAId: true,
  dmMemberBId: true,
} as const;

const PAIR_PERSON_SELECT = {
  id: true,
  timeZone: true,
  user: {
    select: {
      name: true,
      firstName: true,
      lastName: true,
      image: true,
      imageTransformedAt: true,
    },
  },
} as const;

export interface LoadPairCallContentOptions {
  readonly callId: string;
  readonly memberId: string;
  readonly memberIs: "recipient" | "partner";
}

export const loadPairCallContent = Effect.fn("CallNotification.loadPairContent")(function* ({
  callId,
  memberId,
  memberIs,
}: LoadPairCallContentOptions) {
  const db = yield* PrismaService;
  const { getFileIfKey } = yield* S3Service;

  const call = yield* db.call.findFirst({
    where: { id: callId, teamId: null },
    select: PAIR_CALL_SELECT,
  });
  const pair = Option.flatMap(Option.fromNullable(call), (pairCall) =>
    Option.map(dmPartnerOf({ call: pairCall, memberId }), (otherId) => ({
      found: pairCall,
      recipientId: memberIs === "recipient" ? memberId : otherId,
      partnerId: memberIs === "recipient" ? otherId : memberId,
    })),
  );

  if (Option.isNone(pair)) return Option.none();

  const { found, recipientId, partnerId } = pair.value;
  const people = yield* db.member.findMany({
    where: { id: { in: [recipientId, partnerId] }, deactivated: false },
    select: PAIR_PERSON_SELECT,
  });
  const both = Option.all({
    recipient: Array.findFirst(people, ({ id }) => id === recipientId),
    partner: Array.findFirst(people, ({ id }) => id === partnerId),
  });

  if (Option.isNone(both)) return Option.none();

  const { recipient, partner } = both.value;
  const keys = [NotificationKeys.call(callId)];

  return Option.some({
    call: found,
    callTitle: found.title?.trim() || undefined,
    partner: {
      id: partnerId,
      name: userDisplayName(partner.user),
      firstName: partner.user.firstName,
      lastName: partner.user.lastName,
    },
    timeZone: recipient.timeZone ?? found.timeZone,
    avatar: yield* getFileIfKey({ key: yield* notificationAvatarKey(partner.user) }),
    tags: DM_CALL_NOTIFICATION_TAGS,
    deleteKeys: keys,
    readKeys: [...keys, NotificationKeys.conversation(partnerId)],
    data: { callId, partnerMemberId: partnerId, tags: DM_CALL_NOTIFICATION_TAGS },
    redirectUrl: `${appUrl}${dmCallPath({ personId: partnerId, callId })}`,
  });
});

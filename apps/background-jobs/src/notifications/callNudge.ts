import type { CreatedNotificationRow } from "#lib/notifications/index";
import { PrismaService } from "@reintersect/database";
import { isPresentInCall } from "@reintersect/effect/calls";
import { conversationPath } from "@reintersect/effect/schema";
import { AnalyticsService, S3Service } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { Clock, Effect, Match, Option, Schema } from "effect";
import { callNudgeSignals } from "#activity/signals/calls";
import { createNotification } from "#lib/notifications/index";
import {
  CALL_NOTIFICATION_TAGS,
  loadCallNotificationContent,
} from "#notifications/callNotificationContent";
import { activeUnmutedNotificationTeamMemberWhere } from "#notifications/notificationRecipientEligibility";
import { NotificationKeys } from "#notifications/utils";

const CallNudgePayload = Schema.Struct({
  callId: Schema.String,
  memberId: Schema.String,
  reason: Schema.Literal("topic", "asked"),
  entity: Schema.NullOr(Schema.String),
  quote: Schema.NullOr(Schema.String),
  askedByMemberId: Schema.NullOr(Schema.String),
  whileAway: Schema.Boolean,
});

type CallNudgePayload = typeof CallNudgePayload.Type;

interface CallRouteOptions {
  readonly callId: string;
  readonly postId: string;
  readonly teamSlug: string;
}

const callRoutePermalink = ({ callId, postId, teamSlug }: CallRouteOptions) =>
  new URL(`${conversationPath({ postId, teamSlug })}/call/${callId}`, appUrl).toString();

const loadAsker = Effect.fn("CallNudgeNotification.loadAsker")(function* (
  askedByMemberId: string | null,
) {
  const db = yield* PrismaService;

  if (askedByMemberId === null) return Option.none();

  const asker = yield* db.member.findUnique({
    where: { id: askedByMemberId },
    select: { user: { select: { firstName: true, image: true } } },
  });

  return Option.map(Option.fromNullable(asker), ({ user }) => user);
});

export const CallNudgeNotification = createNotification({
  id: "call-nudge",
  activity: callNudgeSignals,
  payload: CallNudgePayload,
  membersToNotify: Effect.fn("CallNudgeNotification.membersToNotify")(function* ({
    callId,
    memberId,
    whileAway,
  }: CallNudgePayload) {
    const db = yield* PrismaService;

    const now = yield* Clock.currentTimeMillis;
    const member = yield* db.teamMember.findFirst({
      where: {
        ...activeUnmutedNotificationTeamMemberWhere(new Date(now)),
        memberId,
        team: { calls: { some: { id: callId, status: "live" } } },
      },
      select: { memberId: true },
    });

    if (member === null) return [];
    if (!whileAway && (yield* isPresentInCall({ callId, memberId }))) return [];

    return [memberId];
  }),
  create: Effect.fn("CallNudgeNotification.create")(function* ({
    askedByMemberId,
    callId,
    entity,
    quote,
    reason,
  }: CallNudgePayload) {
    const { getFileIfKey } = yield* S3Service;

    const content = yield* loadCallNotificationContent(callId);

    if (Option.isNone(content) || content.value.call.status !== "live") return;

    const { call, conversationTitle, data } = content.value;
    const asker = yield* loadAsker(askedByMemberId);
    const askerName = Option.match(asker, {
      onNone: () => "Someone",
      onSome: ({ firstName }) => firstName?.trim() || "Someone",
    });

    return {
      tags: CALL_NOTIFICATION_TAGS,
      deleteKeys: [
        NotificationKeys.team(call.team.id),
        NotificationKeys.post(call.postId),
        NotificationKeys.call(callId),
      ],
      readKeys: [NotificationKeys.call(callId)],
      subject: Match.value({ reason, entity }).pipe(
        Match.when(
          { reason: "topic", entity: Match.string },
          ({ entity: topic }) => `The ${topic} just came up in the call`,
        ),
        Match.orElse(() => `${askerName} asked you to join the call`),
      ),
      body: quote ?? conversationTitle,
      avatar: Option.isSome(asker) ? yield* getFileIfKey({ key: asker.value.image }) : undefined,
      data: { ...data, workflow: "call-nudge", reason },
      redirectUrl: callRoutePermalink({ callId, postId: call.postId, teamSlug: call.team.slug }),
    };
  }),
  afterCreate: Effect.fn("CallNudgeNotification.afterCreate")(function* (
    rows: ReadonlyArray<CreatedNotificationRow>,
    { askedByMemberId, callId, memberId, reason }: CallNudgePayload,
  ) {
    const db = yield* PrismaService;
    const analytics = yield* AnalyticsService;

    if (rows.length === 0) return;

    const call = yield* db.call.findUnique({
      where: { id: callId },
      select: { organizationId: true, teamId: true, createdById: true },
    });

    if (call === null) return;

    const actor = yield* db.member.findUnique({
      where: { id: askedByMemberId ?? call.createdById },
      select: { id: true, userId: true },
    });

    if (actor === null) return;

    yield* analytics
      .forSubject({
        memberId: actor.id,
        orgId: call.organizationId,
        userId: actor.userId,
        circleId: call.teamId ?? undefined,
      })
      .capture("call_nudge_sent", {
        $insert_id: `nudge-${callId}-${memberId}`,
        call_id: callId,
        reason,
      });
  }),
});

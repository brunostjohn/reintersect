import type { CreatedNotificationRow } from "#lib/notifications/index";
import { PrismaService } from "@reintersect/database";
import { getConversationPermalink } from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Clock, Effect, Option, pipe, Schema } from "effect";
import { externalPromiseOverdueSignals } from "#activity/signals/dmExtras";
import { daysOverdue } from "#calls/counterparts/overdue";
import { counterpartPromiseOverdueSubject } from "#calls/counterparts/overdueCopy";
import { createNotification } from "#lib/notifications/index";
import { loadCallNotificationContent } from "#notifications/callNotificationContent";
import { activeUnmutedNotificationTeamMemberWhere } from "#notifications/notificationRecipientEligibility";
import { NotificationKeys } from "#notifications/utils";
import {
  EXTERNAL_PROMISE_OVERDUE_NOTIFICATION,
  externalPromiseNudgeRecipient,
} from "#people/externalPromiseOverdue";

const EXTERNAL_PROMISE_TAGS = ["promises"];

const ExternalPromiseOverduePayload = Schema.Struct({ personPromiseId: Schema.String });

type ExternalPromiseOverduePayload = typeof ExternalPromiseOverduePayload.Type;

const NUDGE_RECIPIENT_SELECT = { id: true, deactivated: true, timeZone: true } as const;

const loadOverduePromise = Effect.fn("ExternalPromiseOverdueNotification.loadPromise")(function* ({
  personPromiseId,
}: ExternalPromiseOverduePayload) {
  const db = yield* PrismaService;

  const promise = yield* db.personPromise.findFirst({
    where: { id: personPromiseId, status: "open", overdueNotifiedAt: { not: null } },
    select: {
      id: true,
      text: true,
      dueAt: true,
      callId: true,
      teamId: true,
      postId: true,
      person: { select: { name: true } },
      team: { select: { slug: true } },
      owedTo: { select: NUDGE_RECIPIENT_SELECT },
      call: { select: { createdBy: { select: NUDGE_RECIPIENT_SELECT } } },
    },
  });

  return pipe(
    Option.fromNullable(promise),
    Option.flatMap((row) =>
      Option.all({
        dueAt: Option.fromNullable(row.dueAt),
        recipient: externalPromiseNudgeRecipient(row),
      }).pipe(Option.map((known) => ({ ...row, ...known }))),
    ),
  );
});

type OverduePromise = Option.Option.Value<
  Effect.Effect.Success<ReturnType<typeof loadOverduePromise>>
>;

const conversationTarget = ({ postId, team }: OverduePromise) =>
  Option.map(
    Option.all({ postId: Option.fromNullable(postId), slug: Option.fromNullable(team?.slug) }),
    ({ postId: id, slug }) => ({
      deleteKeys: [NotificationKeys.post(id)],
      readKeys: [NotificationKeys.post(id)],
      data: {},
      redirectUrl: getConversationPermalink({ origin: appUrl, teamSlug: slug, postId: id }),
    }),
  );

const notificationTarget = Effect.fn("ExternalPromiseOverdueNotification.target")(function* (
  promise: OverduePromise,
) {
  const content = yield* Effect.transposeMapOption(
    Option.fromNullable(promise.callId),
    loadCallNotificationContent,
  );

  return pipe(
    Option.flatten(content),
    Option.map(({ call, data, redirectUrl }) => ({
      deleteKeys: [NotificationKeys.post(call.postId), NotificationKeys.call(call.id)],
      readKeys: [NotificationKeys.post(call.postId)],
      data: { ...data },
      redirectUrl,
    })),
    Option.orElse(() => conversationTarget(promise)),
    Option.getOrElse(() => ({
      deleteKeys: [],
      readKeys: [],
      data: {},
      redirectUrl: new URL("/", appUrl).toString(),
    })),
  );
});

export const ExternalPromiseOverdueNotification = createNotification({
  id: EXTERNAL_PROMISE_OVERDUE_NOTIFICATION,
  activity: externalPromiseOverdueSignals,
  payload: ExternalPromiseOverduePayload,
  membersToNotify: Effect.fn("ExternalPromiseOverdueNotification.membersToNotify")(function* (
    payload: ExternalPromiseOverduePayload,
  ) {
    const db = yield* PrismaService;

    const now = new Date(yield* Clock.currentTimeMillis);
    const promise = yield* loadOverduePromise(payload);

    if (Option.isNone(promise)) return [];

    const { recipient, teamId } = promise.value;
    const inCircle = yield* Effect.transposeMapOption(Option.fromNullable(teamId), (id) =>
      db.teamMember.count({
        where: {
          ...activeUnmutedNotificationTeamMemberWhere(now),
          teamId: id,
          memberId: recipient.id,
        },
      }),
    );
    const reaches = Option.match(inCircle, { onNone: () => true, onSome: (count) => count > 0 });

    return reaches ? [recipient.id] : [];
  }),
  create: Effect.fn("ExternalPromiseOverdueNotification.create")(function* (
    payload: ExternalPromiseOverduePayload,
  ) {
    const promise = yield* loadOverduePromise(payload);

    if (Option.isNone(promise)) return;

    const now = new Date(yield* Clock.currentTimeMillis);
    const { dueAt, person, recipient, text } = promise.value;
    const target = yield* notificationTarget(promise.value);

    return {
      tags: EXTERNAL_PROMISE_TAGS,
      deleteKeys: target.deleteKeys,
      readKeys: target.readKeys,
      subject: counterpartPromiseOverdueSubject({
        dueAt,
        late: daysOverdue({ dueAt, now, timeZone: recipient.timeZone }),
        promiser: Option.some(person.name),
      }),
      body: text,
      data: {
        ...target.data,
        personPromiseId: payload.personPromiseId,
        workflow: EXTERNAL_PROMISE_OVERDUE_NOTIFICATION,
      },
      redirectUrl: target.redirectUrl,
    };
  }),
  afterCreate: Effect.fn("ExternalPromiseOverdueNotification.afterCreate")(function* (
    rows: ReadonlyArray<CreatedNotificationRow>,
    { personPromiseId }: ExternalPromiseOverduePayload,
  ) {
    const db = yield* PrismaService;
    const analytics = yield* AnalyticsService;

    const recipient = Array.head(rows);

    if (Option.isNone(recipient)) return;

    const member = yield* db.member.findUnique({
      where: { id: recipient.value.memberId },
      select: { id: true, organizationId: true, userId: true },
    });

    if (member === null) return;

    yield* analytics
      .forSubject({ memberId: member.id, orgId: member.organizationId, userId: member.userId })
      .capture("external_promise_overdue_notified", {
        $insert_id: `external-promise-overdue-${personPromiseId}`,
        person_promise_id: personPromiseId,
      });
  }),
});

import type { CreatedNotificationRow } from "#lib/notifications/index";
import { COUNTERPART_PROMISE_TAG } from "@reintersect/agent-memory";
import { AGENT_MEMORY_CURRENT_WHERE, PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { Array, Clock, Effect, Option, pipe, Schema } from "effect";
import { counterpartOverdueSignals } from "#activity/signals/dmExtras";
import { daysOverdue } from "#calls/counterparts/overdue";
import { counterpartPromiseOverdueSubject, promiserOf } from "#calls/counterparts/overdueCopy";
import { createNotification } from "#lib/notifications/index";
import {
  CALL_NOTIFICATION_TAGS,
  loadCallNotificationContent,
} from "#notifications/callNotificationContent";
import { activeUnmutedNotificationTeamMemberWhere } from "#notifications/notificationRecipientEligibility";
import { NotificationKeys } from "#notifications/utils";

const WORKFLOW = "counterpart-promise-overdue";

const CounterpartPromiseOverduePayload = Schema.Struct({
  callId: Schema.String,
  memoryId: Schema.String,
});

type CounterpartPromiseOverduePayload = typeof CounterpartPromiseOverduePayload.Type;

const loadOpenPromise = Effect.fn("CounterpartPromiseOverdueNotification.loadPromise")(function* ({
  callId,
  memoryId,
}: CounterpartPromiseOverduePayload) {
  const db = yield* PrismaService;

  const promise = yield* db.agentMemory.findFirst({
    where: {
      id: memoryId,
      tag: COUNTERPART_PROMISE_TAG,
      keptAt: null,
      ...AGENT_MEMORY_CURRENT_WHERE,
      provenance: { some: { callId } },
    },
    select: {
      text: true,
      dueAt: true,
      teamId: true,
      entities: {
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: { name: true, type: true },
      },
    },
  });

  return pipe(
    Option.fromNullable(promise),
    Option.flatMap(({ dueAt, teamId, ...row }) =>
      Option.all({ dueAt: Option.fromNullable(dueAt), teamId: Option.fromNullable(teamId) }).pipe(
        Option.map((known) => ({ ...row, ...known })),
      ),
    ),
  );
});

export const CounterpartPromiseOverdueNotification = createNotification({
  id: "counterpart-promise-overdue",
  activity: counterpartOverdueSignals,
  payload: CounterpartPromiseOverduePayload,
  membersToNotify: Effect.fn("CounterpartPromiseOverdueNotification.membersToNotify")(function* (
    payload: CounterpartPromiseOverduePayload,
  ) {
    const db = yield* PrismaService;

    const now = yield* Clock.currentTimeMillis;
    const promise = yield* loadOpenPromise(payload);

    if (Option.isNone(promise)) return [];

    const organizer = yield* db.teamMember.findFirst({
      where: {
        ...activeUnmutedNotificationTeamMemberWhere(new Date(now)),
        teamId: promise.value.teamId,
        team: { calls: { some: { id: payload.callId } } },
        member: { createdCalls: { some: { id: payload.callId } } },
      },
      select: { memberId: true },
    });

    return organizer === null ? [] : [organizer.memberId];
  }),
  create: Effect.fn("CounterpartPromiseOverdueNotification.create")(function* (
    payload: CounterpartPromiseOverduePayload,
  ) {
    const promise = yield* loadOpenPromise(payload);

    if (Option.isNone(promise)) return;

    const content = yield* loadCallNotificationContent(payload.callId);

    if (Option.isNone(content)) return;

    const now = new Date(yield* Clock.currentTimeMillis);
    const { call, data, redirectUrl } = content.value;
    const { dueAt, entities, text } = promise.value;

    return {
      tags: CALL_NOTIFICATION_TAGS,
      deleteKeys: [
        NotificationKeys.team(call.team.id),
        NotificationKeys.post(call.postId),
        NotificationKeys.call(call.id),
      ],
      readKeys: [NotificationKeys.post(call.postId)],
      subject: counterpartPromiseOverdueSubject({
        dueAt,
        late: daysOverdue({ dueAt, now, timeZone: call.createdBy.timeZone }),
        promiser: promiserOf(entities),
      }),
      body: text,
      data: { ...data, memoryId: payload.memoryId, workflow: WORKFLOW },
      redirectUrl,
    };
  }),
  afterCreate: Effect.fn("CounterpartPromiseOverdueNotification.afterCreate")(function* (
    rows: ReadonlyArray<CreatedNotificationRow>,
    { callId, memoryId }: CounterpartPromiseOverduePayload,
  ) {
    const db = yield* PrismaService;
    const analytics = yield* AnalyticsService;

    const recipient = Array.head(rows);

    if (Option.isNone(recipient)) return;

    const organizer = yield* db.member.findUnique({
      where: { id: recipient.value.memberId },
      select: { id: true, organizationId: true, userId: true },
    });

    if (organizer === null) return;

    yield* analytics
      .forSubject({
        memberId: organizer.id,
        orgId: organizer.organizationId,
        userId: organizer.userId,
      })
      .capture("counterpart_promise_overdue_notified", {
        $insert_id: `counterpart-promise-overdue-${memoryId}`,
        call_id: callId,
      });
  }),
});

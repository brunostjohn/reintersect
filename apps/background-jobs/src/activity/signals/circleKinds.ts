import type { AppPublishSignalSchema, CircleNoticeSignalSchema } from "@reintersect/effect/schema";
import type { ActivitySignalBuilderInput } from "#activity/notificationSignals";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Effect, Option } from "effect";
import { EMPTY_ACTIVITY_FACTS } from "#lib/notifications/activityFields";
import { contextOfFacts } from "./conversation";

type CircleNoticeSignal = typeof CircleNoticeSignalSchema.Type;

type AppPublishSignal = typeof AppPublishSignalSchema.Type;

const circleContext = (teamId: string, name: string) =>
  contextOfFacts({
    ...EMPTY_ACTIVITY_FACTS,
    circleId: Option.some(teamId),
    title: Option.some(name),
    titleByMachine: false,
  });

const CIRCLE_NOTICE = { tier: "worthKnowing", verb: null, target: null } as const;

export const addedToCircleSignals = Effect.fn("activity.signals.addedToCircle")(function* ({
  payload: { teamId, memberId },
  context,
  memberIds,
}: ActivitySignalBuilderInput<{ readonly teamId: string; readonly memberId: string }>) {
  const db = yield* PrismaService;

  const membership = yield* db.teamMember.findUnique({
    where: { teamId_memberId: { teamId, memberId } },
    select: {
      createdAt: true,
      joinedAt: true,
      team: { select: { orgId: true, name: true } },
    },
  });

  if (membership === null) return [];

  const addedAt = (membership.joinedAt ?? membership.createdAt).getTime();

  return [
    {
      kind: "added-to-circle",
      organizationId: membership.team.orgId,
      context: circleContext(teamId, membership.team.name),
      subject: { kind: "circle", id: teamId },
      occurrenceKey: `circleMember:${teamId}:${memberId}:${addedAt}`,
      actorId: context.actorId ?? null,
      occurredAt: addedAt,
      watchingMemberIds: [],
      audience: Array.map(memberIds, (id) => ({
        memberId: id,
        reason: "addedToCircle" as const,
        ...CIRCLE_NOTICE,
        readAt: null,
      })),
    } satisfies CircleNoticeSignal,
  ];
});

interface ConversionReminderPayload {
  readonly peerId: string;
  readonly window: string;
}

export const connectConversionReminderSignals = Effect.fn(
  "activity.signals.connectConversionReminder",
)(function* ({
  payload: { peerId, window },
  memberIds,
}: ActivitySignalBuilderInput<ConversionReminderPayload>) {
  const db = yield* PrismaService;

  const peer = yield* db.teamConnectionPeer.findUnique({
    where: { id: peerId },
    select: { team: { select: { id: true, orgId: true, name: true } } },
  });

  if (peer?.team == null) return [];

  const { team } = peer;

  return [
    {
      kind: "connect-conversion-reminder",
      organizationId: team.orgId,
      context: circleContext(team.id, team.name),
      subject: { kind: "circle", id: team.id },
      occurrenceKey: `connectConversion:${peerId}:${window}`,
      actorId: null,
      occurredAt: yield* Clock.currentTimeMillis,
      watchingMemberIds: [],
      audience: Array.map(memberIds, (id) => ({
        memberId: id,
        reason: "followingCircle" as const,
        ...CIRCLE_NOTICE,
        readAt: null,
      })),
    } satisfies CircleNoticeSignal,
  ];
});

export const appPublishRequestedSignals = Effect.fn("activity.signals.appPublishRequested")(
  function* ({
    payload: { requestId },
    memberIds,
  }: ActivitySignalBuilderInput<{ readonly requestId: string }>) {
    const db = yield* PrismaService;

    const request = yield* db.appPublishRequest.findUnique({
      where: { id: requestId },
      select: {
        organizationId: true,
        requestedByMemberId: true,
        createdAt: true,
        app: { select: { name: true } },
      },
    });

    if (request === null) return [];

    const identity = `appPublish:${requestId}`;

    return [
      {
        kind: "app-publish-requested",
        organizationId: request.organizationId,
        context: contextOfFacts({
          ...EMPTY_ACTIVITY_FACTS,
          title: Option.some(request.app.name),
          titleByMachine: false,
        }),
        subject: { kind: "appPublishRequest", id: requestId },
        occurrenceKey: identity,
        actorId: request.requestedByMemberId,
        occurredAt: request.createdAt.getTime(),
        watchingMemberIds: [],
        audience: Array.map(memberIds, (memberId) => ({
          memberId,
          reason: "appPublishRequested" as const,
          tier: "needsYou" as const,
          verb: "approve" as const,
          target: null,
          readAt: null,
          repliedAt: null,
          request: { identity, mode: "exact" as const },
        })),
      } satisfies AppPublishSignal,
    ];
  },
);

import type { Prisma } from "@reintersect/database";
import { m } from "@reintersect/copy/messages";
import { PrismaService } from "@reintersect/database";
import { externalDisplayName } from "@reintersect/effect/calls";
import { Array, Clock, Effect, HashSet, Option, pipe } from "effect";
import { callConversationTitle, callPermalink } from "#calls/display";
import { CALL_NOTIFICATION_TAGS } from "#notifications/callNotificationContent";
import { activeUnmutedNotificationTeamMemberWhere } from "#notifications/notificationRecipientEligibility";
import { NotificationKeys } from "#notifications/utils";

const STARTER_SELECT = {
  kind: true,
  memberId: true,
  displayName: true,
  avatarUrl: true,
  externalWorkspaceName: true,
  member: { select: { user: { select: { firstName: true } } } },
} satisfies Prisma.ActorSelect;

type Starter = Prisma.ActorGetPayload<{ select: typeof STARTER_SELECT }>;

const starterName = (starter: Starter) =>
  Option.match(Option.fromNullable(starter.member?.user.firstName?.trim() || null), {
    onSome: (firstName) => firstName,
    onNone: () =>
      externalDisplayName({
        name: starter.displayName?.trim() || m.connect_call_notify_someone(),
        workspaceName: starter.externalWorkspaceName,
      }),
  });

export const loadCallMirrorNotificationContent = Effect.fn("ConnectCallNotification.loadContent")(
  function* (mirrorId: string) {
    const db = yield* PrismaService;

    const mirror = yield* db.connectCallMirror.findUnique({
      where: { id: mirrorId },
      select: {
        status: true,
        title: true,
        summary: true,
        originWorkspaceName: true,
        postId: true,
        post: { select: { id: true, title: true, aiGeneratedTitle: true } },
        team: { select: { id: true, name: true, emoji: true, slug: true } },
        postEvents: {
          where: { kind: "callStarted" },
          orderBy: { id: "desc" },
          take: 1,
          select: { actor: { select: STARTER_SELECT } },
        },
      },
    });

    if (mirror === null) return Option.none();

    const conversationTitle = yield* callConversationTitle(mirror.post);
    const starter = Option.flatMap(Array.head(mirror.postEvents), ({ actor }) =>
      Option.fromNullable(actor),
    );

    return Option.some({
      mirror,
      callTitle: mirror.title?.trim() || undefined,
      conversationTitle,
      starter,
      starterName: Option.match(starter, {
        onNone: () =>
          externalDisplayName({
            name: m.connect_call_notify_someone(),
            workspaceName: mirror.originWorkspaceName,
          }),
        onSome: starterName,
      }),
      deleteKeys: [
        NotificationKeys.team(mirror.team.id),
        NotificationKeys.post(mirror.postId),
        NotificationKeys.callMirror(mirrorId),
      ],
      readKeys: [NotificationKeys.post(mirror.postId), NotificationKeys.callMirror(mirrorId)],
      data: {
        callMirrorId: mirrorId,
        postId: mirror.postId,
        circleId: mirror.team.id,
        circleName: mirror.team.name,
        circleEmoji: mirror.team.emoji,
        tags: CALL_NOTIFICATION_TAGS,
      },
      redirectUrl: callPermalink({
        callId: mirrorId,
        postId: mirror.postId,
        teamSlug: mirror.team.slug,
      }),
    });
  },
);

export interface ResolveCallMirrorRecipientsOptions {
  readonly mirrorId: string;
  readonly excludedMemberIds: ReadonlyArray<string>;
}

export const resolveCallMirrorRecipients = Effect.fn("ConnectCallNotification.resolveRecipients")(
  function* ({ mirrorId, excludedMemberIds }: ResolveCallMirrorRecipientsOptions) {
    const db = yield* PrismaService;
    const now = yield* Clock.currentTimeMillis;

    const postForMirror = { callMirrors: { some: { id: mirrorId } } };
    const members = yield* db.teamMember.findMany({
      where: {
        ...activeUnmutedNotificationTeamMemberWhere(new Date(now)),
        team: { callMirrors: { some: { id: mirrorId } } },
        OR: [
          { notificationMode: "all" },
          {
            postSubscriptions: {
              some: { post: postForMirror, notificationPreference: "following" },
            },
          },
        ],
        AND: [
          {
            NOT: {
              postSubscriptions: { some: { post: postForMirror, notificationPreference: "muted" } },
            },
          },
        ],
      },
      select: { memberId: true },
    });
    const excluded = HashSet.fromIterable(excludedMemberIds);

    return pipe(
      members,
      Array.map(({ memberId }) => memberId),
      Array.filter((memberId) => !HashSet.has(excluded, memberId)),
      Array.dedupe,
    );
  },
);

export const resolveCallMirrorAttendeeRecipients = Effect.fn(
  "ConnectCallNotification.resolveAttendeeRecipients",
)(function* (mirrorId: string) {
  const db = yield* PrismaService;
  const now = yield* Clock.currentTimeMillis;

  const mirror = yield* db.connectCallMirror.findUnique({
    where: { id: mirrorId },
    select: { people: true },
  });
  const attendeeActorIds = Array.filterMap(mirror?.people ?? [], ({ kind, joined, actorId }) =>
    Option.filter(Option.fromNullable(actorId), () => kind === "local" && joined),
  );

  if (Array.isEmptyReadonlyArray(attendeeActorIds)) return [];

  const postForMirror = { callMirrors: { some: { id: mirrorId } } };
  const members = yield* db.teamMember.findMany({
    where: {
      ...activeUnmutedNotificationTeamMemberWhere(new Date(now)),
      team: { callMirrors: { some: { id: mirrorId } } },
      AND: [
        { member: { actor: { id: { in: attendeeActorIds } } } },
        {
          NOT: {
            postSubscriptions: { some: { post: postForMirror, notificationPreference: "muted" } },
          },
        },
      ],
    },
    select: { memberId: true },
  });

  return Array.dedupe(Array.map(members, ({ memberId }) => memberId));
});

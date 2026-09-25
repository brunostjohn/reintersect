import { PrismaService } from "@reintersect/database";
import { decodeUlidTime } from "@reintersect/database/ulid";
import { Array, Effect, HashSet, pipe } from "effect";
import { activeUnmutedNotificationTeamMemberWhere } from "#notifications/notificationRecipientEligibility";

interface ResolveAppStreamRecipientsOptions {
  appStreamId: string;
  now: Date;
  teamId: string;
}

export const resolveAppStreamRecipients = Effect.fn("AppStreamActivityNotification.recipients")(
  function* ({ appStreamId, now, teamId }: ResolveAppStreamRecipientsOptions) {
    const db = yield* PrismaService;

    const members = yield* db.teamMember.findMany({
      where: {
        ...activeUnmutedNotificationTeamMemberWhere(now),
        teamId,
        team: { appStreams: { some: { id: appStreamId, revokedAt: null } } },
        AND: [{ NOT: { appStreamSubscriptions: { some: { appStreamId, subscribed: false } } } }],
      },
      select: { memberId: true },
    });

    return pipe(
      members,
      Array.map(({ memberId }) => memberId),
    );
  },
);

interface ResolveAppStreamEpisodeCreatorsOptions {
  appStreamId: string;
  eventId: string;
  memberIds: string[];
}

export const resolveAppStreamEpisodeCreators = Effect.fn(
  "AppStreamActivityNotification.episodeCreators",
)(function* ({ appStreamId, eventId, memberIds }: ResolveAppStreamEpisodeCreatorsOptions) {
  const db = yield* PrismaService;

  if (memberIds.length === 0) return [];

  const seenSubscriptions = yield* db.appStreamSubscription.findMany({
    where: {
      appStreamId,
      lastSeenAt: { gte: new Date(decodeUlidTime(eventId)) },
      teamMember: { memberId: { in: memberIds } },
    },
    select: { teamMember: { select: { memberId: true } } },
  });
  const seenMemberIds = pipe(
    seenSubscriptions,
    Array.map(({ teamMember: { memberId } }) => memberId),
    HashSet.fromIterable,
  );

  return pipe(
    memberIds,
    Array.filter((memberId) => !HashSet.has(seenMemberIds, memberId)),
  );
});

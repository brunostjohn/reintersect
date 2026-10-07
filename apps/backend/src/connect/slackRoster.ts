import type {
  SlackEventCallback,
  SlackMembershipEvent,
  SlackUserChangeEvent,
} from "@reintersect/effect/schema";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import {
  CONNECT_RECEIVING_PEER_STATUSES,
  SlackMembershipEventSchema,
  SlackUserChangeEventSchema,
} from "@reintersect/effect/schema";
import {
  applyRosterLeave,
  applyRosterProfile,
  CONNECT_ROSTER_SYNC_JOB_OPTIONS,
} from "@reintersect/effect/services/connect";
import { Array, Effect, Match, Option, Schema, String } from "effect";
import { DbError } from "#errors/index";

export interface SlackRosterEventOptions {
  readonly envelope: SlackEventCallback;
  readonly installationIds: ReadonlyArray<string>;
}

const isMembershipEvent = Schema.is(SlackMembershipEventSchema);

const isUserChangeEvent = Schema.is(SlackUserChangeEventSchema);

const dbFailure = (message: string) => () => new DbError({ message });

const schedulingFailure = dbFailure("Failed to schedule the Slack roster sync");

const endOfEventSecond = ({ event_time }: SlackEventCallback) =>
  new Date((Math.floor(event_time) + 1) * 1000 - 1);

const firstNonEmpty = (values: ReadonlyArray<string | undefined>) =>
  Array.findFirst(Array.filterMap(values, Option.fromNullable), String.isNonEmpty);

const liveRosterPeerIds = Effect.fn("connect.slack.roster.livePeers")(function* (
  installationIds: ReadonlyArray<string>,
  channelId?: string,
) {
  const db = yield* PrismaService;

  const peers = yield* db.teamConnectionPeer
    .findMany({
      where: {
        kind: "slack",
        chatInstallationId: { in: [...installationIds] },
        chatChannelId: channelId,
        status: { in: [...CONNECT_RECEIVING_PEER_STATUSES] },
        rosterFrozenAt: null,
      },
      select: { id: true },
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the Slack roster peers")));

  return Array.map(peers, ({ id }) => id);
});

const applyMembership = Effect.fn("connect.slack.roster.membership")(function* (
  event: SlackMembershipEvent,
  { envelope, installationIds }: SlackRosterEventOptions,
) {
  const schedule = yield* BackgroundJobs;

  const peerIds = yield* liveRosterPeerIds(installationIds, event.channel);

  yield* Match.value(event.type).pipe(
    Match.when("member_joined_channel", () =>
      Effect.forEach(
        peerIds,
        (peerId) =>
          schedule("connect-chat-roster-sync", {
            payload: { peerId, externalUserIds: [event.user] },
            idempotencyKey: `${peerId}-${envelope.event_id}`,
            ...CONNECT_ROSTER_SYNC_JOB_OPTIONS,
          }).pipe(
            Effect.catchTags({ AddJobError: schedulingFailure, GetQueueError: schedulingFailure }),
          ),
        { discard: true },
      ),
    ),
    Match.when("member_left_channel", () =>
      Effect.forEach(
        peerIds,
        (peerId) =>
          applyRosterLeave({
            peerId,
            externalUserId: event.user,
            at: endOfEventSecond(envelope),
          }).pipe(Effect.mapError(dbFailure("Failed to remove a Slack roster member"))),
        { discard: true },
      ),
    ),
    Match.exhaustive,
  );
});

const applyUserChange = Effect.fn("connect.slack.roster.userChange")(function* (
  { user }: SlackUserChangeEvent,
  { envelope, installationIds }: SlackRosterEventOptions,
) {
  const db = yield* PrismaService;

  const peerIds = yield* liveRosterPeerIds(installationIds);
  const rows = yield* db.connectChannelMember
    .findMany({
      where: { peerId: { in: peerIds }, externalUserId: user.id, state: "present" },
      select: { peerId: true, displayName: true, avatarUrl: true },
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the Slack roster members")));
  const member = {
    externalUserId: user.id,
    displayName: Option.getOrElse(
      firstNonEmpty([user.profile.display_name, user.profile.real_name]),
      () => user.id,
    ),
    avatarUrl: Option.getOrNull(firstNonEmpty([user.profile.image_192, user.profile.image_72])),
  };

  yield* Effect.if(user.deleted === true, {
    onTrue: () =>
      Effect.forEach(
        rows,
        ({ peerId }) =>
          applyRosterLeave({ peerId, externalUserId: user.id, at: endOfEventSecond(envelope) }),
        { discard: true },
      ),
    onFalse: () =>
      Effect.forEach(
        Array.filter(
          rows,
          ({ displayName, avatarUrl }) =>
            displayName !== member.displayName || avatarUrl !== member.avatarUrl,
        ),
        ({ peerId }) => applyRosterProfile({ peerId, member }),
        { discard: true },
      ),
  }).pipe(Effect.mapError(dbFailure("Failed to update a Slack roster member")));
});

export const applySlackRosterEvent = Effect.fn("connect.slack.roster.applyEvent")(
  (options: SlackRosterEventOptions) =>
    Match.value(options.envelope.event).pipe(
      Match.when(isMembershipEvent, (event) => applyMembership(event, options)),
      Match.when(isUserChangeEvent, (event) => applyUserChange(event, options)),
      Match.orElse(() => Effect.void),
    ),
);

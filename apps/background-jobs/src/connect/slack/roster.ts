import type {
  SlackApiError,
  SlackRateLimitedError,
  SlackTokenInvalidError,
} from "@reintersect/effect/errors";
import type { SlackBotUser, SlackToken } from "@reintersect/effect/services";
import type { RosterMember } from "@reintersect/effect/services/connect";
import type { SyncChatChannelRosterOptions } from "#connect/chat/rosterTypes";
import type { SlackRosterTarget } from "#connect/slack/types";
import { PrismaService } from "@reintersect/database";
import { classifyDeliveryFailure, Slack } from "@reintersect/effect/services";
import {
  applyRosterJoin,
  applyRosterLeave,
  applyRosterSnapshot,
} from "@reintersect/effect/services/connect";
import {
  Array,
  Chunk,
  Clock,
  Duration,
  Effect,
  HashMap,
  HashSet,
  Match,
  Option,
  Schedule,
  Stream,
  String,
} from "effect";
import { ChatRosterSyncOutcome } from "#connect/chat/rosterTypes";
import { slackBotToken } from "#connect/slack/token";
import { syncSlackUserGroups } from "#connect/slack/userGroups";

export const SLACK_ROSTER_LIST_USERS_THRESHOLD = 200;

const SLACK_ROSTER_LIST_USERS_SCAN_LIMIT = 20_000;

const SLACK_ROSTER_PROFILE_CONCURRENCY = 4;

const SLACK_ROSTER_RATE_LIMIT_MAX_WAIT = Duration.minutes(1);

const SLACK_ROSTER_RATE_LIMIT_RETRIES = 5;

type SlackProfileError = SlackApiError | SlackTokenInvalidError | SlackRateLimitedError;

type SlackProfile = Pick<
  SlackBotUser,
  "id" | "name" | "realName" | "displayName" | "avatarUrl" | "isBot"
>;

const rateLimitWait = (error: SlackProfileError) =>
  error._tag === "SlackRateLimitedError" ? Duration.millis(error.retryAfterMs) : Duration.zero;

const isShortRateLimit = (error: SlackProfileError) =>
  error._tag === "SlackRateLimitedError" &&
  Duration.lessThanOrEqualTo(rateLimitWait(error), SLACK_ROSTER_RATE_LIMIT_MAX_WAIT);

const SLACK_PROFILE_RATE_LIMIT_RETRY = Schedule.identity<SlackProfileError>().pipe(
  Schedule.whileInput(isShortRateLimit),
  Schedule.addDelay(rateLimitWait),
  Schedule.jitteredWith({ min: 1, max: 1.2 }),
  Schedule.intersect(Schedule.recurs(SLACK_ROSTER_RATE_LIMIT_RETRIES)),
);

const toRosterMember = (user: SlackProfile): RosterMember => ({
  externalUserId: user.id,
  displayName: Option.getOrElse(
    Array.findFirst([user.displayName, user.realName, user.name], String.isNonEmpty),
    () => user.id,
  ),
  avatarUrl: Option.getOrNull(user.avatarUrl),
  isBot: user.isBot,
});

const unnamedMember = (externalUserId: string): RosterMember => ({
  externalUserId,
  displayName: externalUserId,
  avatarUrl: null,
  isBot: false,
});

const keyed = (members: ReadonlyArray<RosterMember>) =>
  HashMap.fromIterable(Array.map(members, (member) => [member.externalUserId, member] as const));

const fetchSlackProfile = Effect.fn("connect.chat.roster.slackProfile")(function* (
  token: SlackToken,
  userId: string,
) {
  const client = yield* Slack;

  return yield* client.userInfo({ token, userId }).pipe(
    Effect.retry(SLACK_PROFILE_RATE_LIMIT_RETRY),
    Effect.map(toRosterMember),
    Effect.catchIf(
      (error) => classifyDeliveryFailure(error).kind === "rowTerminal",
      () => Effect.succeed(unnamedMember(userId)),
    ),
  );
});

const fetchSlackProfiles = Effect.fn("connect.chat.roster.slackProfiles")(function* (
  token: SlackToken,
  wanted: ReadonlyArray<string>,
) {
  const client = yield* Slack;

  const wantedIds = HashSet.fromIterable(wanted);
  const listed = yield* Effect.if(wanted.length > SLACK_ROSTER_LIST_USERS_THRESHOLD, {
    onTrue: () =>
      client.listUsers(token).pipe(
        Stream.take(SLACK_ROSTER_LIST_USERS_SCAN_LIMIT),
        Stream.filter(({ id }) => HashSet.has(wantedIds, id)),
        Stream.take(HashSet.size(wantedIds)),
        Stream.map(toRosterMember),
        Stream.runCollect,
        Effect.map((profiles) => keyed(Chunk.toReadonlyArray(profiles))),
      ),
    onFalse: () => Effect.succeed(HashMap.empty<string, RosterMember>()),
  });
  const looked = yield* Effect.forEach(
    Array.filter(wanted, (id) => !HashMap.has(listed, id)),
    (id) => fetchSlackProfile(token, id),
    { concurrency: SLACK_ROSTER_PROFILE_CONCURRENCY },
  );

  yield* Effect.annotateCurrentSpan({
    "connect.roster.profiles.listed": HashMap.size(listed),
    "connect.roster.profiles.looked_up": looked.length,
  });

  return HashMap.union(listed, keyed(looked));
});

const snapshotSlackRoster = Effect.fn("connect.chat.roster.slackSnapshot")(function* ({
  peerId,
  channelId,
  connectBotUserId,
  token,
}: SlackRosterTarget) {
  const db = yield* PrismaService;
  const client = yield* Slack;

  const syncedAt = new Date(yield* Clock.currentTimeMillis);
  const listed = yield* client.listConversationMembers({ token, channelId });

  if (!Array.isNonEmptyReadonlyArray(listed)) {
    yield* Effect.logWarning("Slack listed nobody in a connected channel");

    return ChatRosterSyncOutcome.Skipped({ reason: "empty_roster" });
  }

  const memberIds = Array.filter(listed, (id) => id !== connectBotUserId);
  const known = yield* db.connectChannelMember.findMany({
    where: { peerId },
    select: {
      externalUserId: true,
      displayName: true,
      avatarUrl: true,
      isBot: true,
      state: true,
      forgottenAt: true,
    },
  });

  const settled = keyed(
    Array.filter(
      known,
      ({ state, displayName, externalUserId, forgottenAt }) =>
        forgottenAt !== null || (state === "present" && displayName !== externalUserId),
    ),
  );
  const fetched = yield* fetchSlackProfiles(
    token,
    Array.filter(memberIds, (id) => !HashMap.has(settled, id)),
  );
  const members = Array.filterMap(memberIds, (id) =>
    Option.orElse(HashMap.get(fetched, id), () => HashMap.get(settled, id)),
  );

  return ChatRosterSyncOutcome.Synced(yield* applyRosterSnapshot({ peerId, members, syncedAt }));
});

const refreshSlackMembers = Effect.fn("connect.chat.roster.slackRefresh")(function* (
  { peerId, channelId, connectBotUserId, token }: SlackRosterTarget,
  externalUserIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;
  const client = yield* Slack;

  const at = new Date(yield* Clock.currentTimeMillis);
  const channelMembers = HashSet.remove(
    HashSet.fromIterable(yield* client.listConversationMembers({ token, channelId })),
    connectBotUserId,
  );
  const [absent, present] = Array.partition(Array.dedupe(externalUserIds), (id) =>
    HashSet.has(channelMembers, id),
  );
  const forgotten = keyed(
    yield* db.connectChannelMember.findMany({
      where: { peerId, externalUserId: { in: present }, forgottenAt: { not: null } },
      select: { externalUserId: true, displayName: true, avatarUrl: true, isBot: true },
    }),
  );

  yield* Effect.forEach(present, (id) =>
    Effect.flatMap(
      Option.match(HashMap.get(forgotten, id), {
        onNone: () => fetchSlackProfile(token, id),
        onSome: Effect.succeed,
      }),
      (member) => applyRosterJoin({ peerId, member, at }),
    ),
  );
  yield* Effect.forEach(absent, (externalUserId) =>
    applyRosterLeave({ peerId, externalUserId, at }),
  );

  return ChatRosterSyncOutcome.Refreshed({ present: present.length, absent: absent.length });
});

const skipWhenUnavailable = (error: SlackApiError | SlackTokenInvalidError) =>
  Match.value(classifyDeliveryFailure(error)).pipe(
    Match.when({ kind: "peerTerminal" }, ({ code }) =>
      Effect.logWarning("Slack refused a roster sync", { code }).pipe(
        Effect.as(ChatRosterSyncOutcome.Skipped({ reason: "slack_unavailable" })),
      ),
    ),
    Match.orElse(() => Effect.fail(error)),
  );

export const syncSlackRoster = Effect.fn("connect.chat.roster.syncSlack")(
  function* ({ installationId, externalUserIds, ...channel }: SyncChatChannelRosterOptions) {
    const token = yield* slackBotToken(installationId);
    const target = { ...channel, token };

    return yield* Option.match(externalUserIds, {
      onNone: () => Effect.zipLeft(snapshotSlackRoster(target), syncSlackUserGroups(target)),
      onSome: (ids) => refreshSlackMembers(target, ids),
    });
  },
  Effect.catchTags({
    ConnectApplyPeerTerminalError: ({ code }) =>
      Effect.logWarning("No Slack bot token for a roster sync", { code }).pipe(
        Effect.as(ChatRosterSyncOutcome.Skipped({ reason: "slack_token_unavailable" })),
      ),
    SlackTokenInvalidError: skipWhenUnavailable,
    SlackApiError: skipWhenUnavailable,
  }),
);

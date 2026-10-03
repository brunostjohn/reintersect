import type {
  SlackApiError,
  SlackRateLimitedError,
  SlackTokenInvalidError,
} from "@reintersect/effect/errors";
import type { SlackConversation, SlackToken } from "@reintersect/effect/services";
import type { SnapshotChannel } from "@reintersect/slack-export";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Slack } from "@reintersect/effect/services";
import { Array, Duration, Effect, Schedule } from "effect";
import { SLACK_RATE_LIMIT_MAX_WAIT } from "#slackImport/constants";

const CHANNEL_UPSERT_CHUNK = 2000;

const MEMBERS_RATE_LIMIT_RETRIES = 3;

export interface ChannelMembers {
  readonly memberSlackIds: ReadonlyArray<string>;
  readonly membersUnknown: boolean;
}

export interface SnapshotChannelRow extends SnapshotChannel, ChannelMembers {}

type MembersError = SlackApiError | SlackRateLimitedError | SlackTokenInvalidError;

const MEMBERS_RETRY_SCHEDULE = Schedule.exponential(Duration.seconds(2)).pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(MEMBERS_RATE_LIMIT_RETRIES)),
  Schedule.intersect(Schedule.identity<MembersError>()),
  Schedule.modifyDelay(([, error], delay) =>
    error._tag === "SlackRateLimitedError"
      ? Duration.max(
          delay,
          Duration.min(Duration.millis(error.retryAfterMs), SLACK_RATE_LIMIT_MAX_WAIT),
        )
      : delay,
  ),
  Schedule.whileInput((error: MembersError) => error._tag === "SlackRateLimitedError"),
);

const UNKNOWN_MEMBERS: ChannelMembers = { memberSlackIds: [], membersUnknown: true };

interface ChannelMembersOptions {
  readonly token: SlackToken;
  readonly conversation: SlackConversation;
}

export const channelMembers = Effect.fn("slackImport.snapshotChannelMembers")(function* ({
  token,
  conversation,
}: ChannelMembersOptions) {
  const slack = yield* Slack;

  if (conversation.isArchived) return UNKNOWN_MEMBERS;

  return yield* slack.listConversationMembers({ token, channelId: conversation.id }).pipe(
    Effect.retry(MEMBERS_RETRY_SCHEDULE),
    Effect.map((memberSlackIds) => ({ memberSlackIds, membersUnknown: false })),
    Effect.catchTags({
      SlackApiError: ({ cause }) =>
        Effect.logWarning("Slack channel members are unknown", {
          channelId: conversation.id,
          cause: cause._tag,
        }).pipe(Effect.as(UNKNOWN_MEMBERS)),
      SlackRateLimitedError: ({ retryAfterMs }) =>
        Effect.logWarning("Slack channel members stayed rate limited", {
          channelId: conversation.id,
          retryAfterMs,
        }).pipe(Effect.as(UNKNOWN_MEMBERS)),
    }),
  );
});

interface UpsertSnapshotChannelsOptions {
  readonly importId: string;
  readonly channels: ReadonlyArray<SnapshotChannelRow>;
}

const channelUpsertSql = ({ importId, channels }: UpsertSnapshotChannelsOptions) => Prisma.sql`
  INSERT INTO "SlackImportChannel" AS c (
    "id", "importId", "slackChannelId", "name", "topic", "purpose", "memberCount",
    "memberSlackIds", "membersUnknown", "isArchived", "isPrivate", "isGeneral", "slackCreatedAt",
    "createdAt", "updatedAt"
  )
  SELECT v.id, ${importId}::text, v.slack_channel_id, v.name, v.topic, v.purpose, v.member_count,
    ARRAY(
      SELECT member.slack_user_id
      FROM jsonb_array_elements_text(v.member_slack_ids::jsonb)
        WITH ORDINALITY AS member(slack_user_id, position)
      ORDER BY member.position
    ),
    v.members_unknown, v.is_archived, v.is_private, v.is_general, v.slack_created_at::timestamp(3), (now() AT TIME ZONE 'UTC'), (now() AT TIME ZONE 'UTC')
  FROM unnest(
    ${Array.map(channels, () => createId())}::text[],
    ${Array.map(channels, ({ slackChannelId }) => slackChannelId)}::text[],
    ${Array.map(channels, ({ name }) => name)}::text[],
    ${Array.map(channels, ({ topic }) => topic)}::text[],
    ${Array.map(channels, ({ purpose }) => purpose)}::text[],
    ${Array.map(channels, ({ memberCount }) => memberCount)}::integer[],
    ${Array.map(channels, ({ memberSlackIds }) => JSON.stringify(memberSlackIds))}::text[],
    ${Array.map(channels, ({ membersUnknown }) => membersUnknown)}::boolean[],
    ${Array.map(channels, ({ isArchived }) => isArchived)}::boolean[],
    ${Array.map(channels, ({ isPrivate }) => isPrivate)}::boolean[],
    ${Array.map(channels, ({ isGeneral }) => isGeneral)}::boolean[],
    ${Array.map(channels, ({ createdAt }) => createdAt?.toISOString() ?? null)}::text[]
  ) AS v(
    id, slack_channel_id, name, topic, purpose, member_count, member_slack_ids, members_unknown,
    is_archived, is_private, is_general, slack_created_at
  )
  ON CONFLICT ("importId", "slackChannelId") DO UPDATE SET
    "name" = EXCLUDED."name",
    "topic" = COALESCE(NULLIF(EXCLUDED."topic", ''), c."topic"),
    "purpose" = COALESCE(NULLIF(EXCLUDED."purpose", ''), c."purpose"),
    "memberCount" = COALESCE(EXCLUDED."memberCount", c."memberCount"),
    "memberSlackIds" = CASE
      WHEN cardinality(EXCLUDED."memberSlackIds") > 0 THEN EXCLUDED."memberSlackIds"
      ELSE c."memberSlackIds"
    END,
    "membersUnknown" = EXCLUDED."membersUnknown" AND cardinality(c."memberSlackIds") = 0,
    "isArchived" = EXCLUDED."isArchived",
    "isPrivate" = EXCLUDED."isPrivate",
    "isGeneral" = EXCLUDED."isGeneral",
    "slackCreatedAt" = COALESCE(EXCLUDED."slackCreatedAt", c."slackCreatedAt"),
    "updatedAt" = (now() AT TIME ZONE 'UTC')
`;

export const upsertSnapshotChannels = Effect.fn("slackImport.upsertSnapshotChannels")(function* ({
  importId,
  channels,
}: UpsertSnapshotChannelsOptions) {
  const db = yield* PrismaService;

  const unique = Array.dedupeWith(
    channels,
    (left, right) => left.slackChannelId === right.slackChannelId,
  );
  const chunks = Array.chunksOf(unique, CHANNEL_UPSERT_CHUNK);

  yield* Effect.annotateCurrentSpan({
    "slack_import.id": importId,
    "slack_import.channel_count": unique.length,
    "slack_import.channel_statements": chunks.length,
  });
  yield* Effect.forEach(
    chunks,
    (chunk) => db.$executeRaw(channelUpsertSql({ importId, channels: chunk })),
    { discard: true },
  );

  return unique.length;
});

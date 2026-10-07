import type { SnapshotChannel } from "@reintersect/chat-import";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { PRIVATE_THREAD_KIND } from "@reintersect/zero/chatImport/privacy";
import { Array, Effect, HashMap, Option, Order, pipe } from "effect";

const CHANNEL_UPSERT_CHUNK = 2000;

const CHANNEL_SHARING_WRITE_CONCURRENCY = 8;

export interface ChannelMembers {
  readonly memberSourceIds: ReadonlyArray<string>;
  readonly membersUnknown: boolean;
}

export interface SnapshotChannelRow extends SnapshotChannel, ChannelMembers {}

interface UpsertSnapshotChannelsOptions {
  readonly importId: string;
  readonly channels: ReadonlyArray<SnapshotChannelRow>;
}

const channelUpsertSql = ({ importId, channels }: UpsertSnapshotChannelsOptions) => Prisma.sql`
  INSERT INTO "ChatImportChannel" AS c (
    "id", "importId", "sourceChannelId", "name", "topic", "purpose", "memberCount",
    "memberSourceIds", "membersUnknown", "isArchived", "isPrivate", "isGeneral", "sourceCreatedAt",
    "kind", "categoryName", "sourceParentId", "decision", "skipReason", "createdAt", "updatedAt"
  )
  SELECT v.id, ${importId}::text, v.source_channel_id, v.name, v.topic, v.purpose, v.member_count,
    ARRAY(
      SELECT member.source_user_id
      FROM jsonb_array_elements_text(v.member_source_ids::jsonb)
        WITH ORDINALITY AS member(source_user_id, position)
      ORDER BY member.position
    ),
    v.members_unknown, v.is_archived, v.is_private, v.is_general, v.source_created_at::timestamp(3),
    v.kind::"ChatImportChannelKind", v.category_name, v.source_parent_id,
    CASE WHEN v.kind = ${PRIVATE_THREAD_KIND} THEN 'skip' ELSE 'keep' END::"ChatImportChannelDecision",
    CASE WHEN v.kind = ${PRIVATE_THREAD_KIND} THEN 'private' END::"ChatImportChannelSkipReason",
    (now() AT TIME ZONE 'UTC'), (now() AT TIME ZONE 'UTC')
  FROM unnest(
    ${Array.map(channels, () => createId())}::text[],
    ${Array.map(channels, ({ sourceChannelId }) => sourceChannelId)}::text[],
    ${Array.map(channels, ({ name }) => name)}::text[],
    ${Array.map(channels, ({ topic }) => topic)}::text[],
    ${Array.map(channels, ({ purpose }) => purpose)}::text[],
    ${Array.map(channels, ({ memberCount }) => memberCount)}::integer[],
    ${Array.map(channels, ({ memberSourceIds }) => JSON.stringify(memberSourceIds))}::text[],
    ${Array.map(channels, ({ membersUnknown }) => membersUnknown)}::boolean[],
    ${Array.map(channels, ({ isArchived }) => isArchived)}::boolean[],
    ${Array.map(channels, ({ isPrivate }) => isPrivate)}::boolean[],
    ${Array.map(channels, ({ isGeneral }) => isGeneral)}::boolean[],
    ${Array.map(channels, ({ createdAt }) => createdAt?.toISOString() ?? null)}::text[],
    ${Array.map(channels, ({ kind }) => kind)}::text[],
    ${Array.map(channels, ({ categoryName }) => categoryName)}::text[],
    ${Array.map(channels, ({ sourceParentId }) => sourceParentId)}::text[]
  ) AS v(
    id, source_channel_id, name, topic, purpose, member_count, member_source_ids, members_unknown,
    is_archived, is_private, is_general, source_created_at, kind, category_name, source_parent_id
  )
  ON CONFLICT ("importId", "sourceChannelId") DO UPDATE SET
    "name" = EXCLUDED."name",
    "topic" = COALESCE(NULLIF(EXCLUDED."topic", ''), c."topic"),
    "purpose" = COALESCE(NULLIF(EXCLUDED."purpose", ''), c."purpose"),
    "memberCount" = COALESCE(EXCLUDED."memberCount", c."memberCount"),
    "memberSourceIds" = CASE
      WHEN cardinality(EXCLUDED."memberSourceIds") > 0 THEN EXCLUDED."memberSourceIds"
      ELSE c."memberSourceIds"
    END,
    "membersUnknown" = EXCLUDED."membersUnknown" AND cardinality(c."memberSourceIds") = 0,
    "isArchived" = EXCLUDED."isArchived",
    "isPrivate" = EXCLUDED."isPrivate",
    "isGeneral" = EXCLUDED."isGeneral",
    "sourceCreatedAt" = COALESCE(EXCLUDED."sourceCreatedAt", c."sourceCreatedAt"),
    "kind" = EXCLUDED."kind",
    "categoryName" = EXCLUDED."categoryName",
    "sourceParentId" = EXCLUDED."sourceParentId",
    "updatedAt" = (now() AT TIME ZONE 'UTC')
`;

export const upsertSnapshotChannels = Effect.fn("chatImport.upsertSnapshotChannels")(function* ({
  importId,
  channels,
}: UpsertSnapshotChannelsOptions) {
  const db = yield* PrismaService;

  const unique = Array.dedupeWith(
    channels,
    (left, right) => left.sourceChannelId === right.sourceChannelId,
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

export const refreshSnapshotCounts = Effect.fn("chatImport.refreshSnapshotCounts")(function* (
  importId: string,
) {
  const db = yield* PrismaService;

  const channelCount = yield* db.chatImportChannel.count({
    where: { importId, kind: { not: PRIVATE_THREAD_KIND } },
  });
  const personCount = yield* db.chatImportPerson.count({
    where: { importId, isBot: false, isDeleted: false, isPlaceholder: false },
  });

  yield* db.chatImport.update({ where: { id: importId }, data: { channelCount, personCount } });

  return { channelCount, personCount };
});

interface ChannelSharing {
  readonly sourceChannelId: string;
  readonly sharedWithTeamIds: ReadonlyArray<string>;
}

interface MergeChannelSharingOptions {
  readonly importId: string;
  readonly channels: ReadonlyArray<ChannelSharing>;
}

export const mergeChannelSharing = Effect.fn("chatImport.mergeChannelSharing")(function* ({
  importId,
  channels,
}: MergeChannelSharingOptions) {
  const db = yield* PrismaService;

  const shared = Array.filter(channels, ({ sharedWithTeamIds }) =>
    Array.isNonEmptyReadonlyArray(sharedWithTeamIds),
  );

  yield* Effect.annotateCurrentSpan({
    "slack_import.id": importId,
    "slack_import.shared_channel_count": shared.length,
  });

  if (!Array.isNonEmptyReadonlyArray(shared)) return 0;

  const stored = yield* db.chatImportChannel.findMany({
    where: {
      importId,
      sourceChannelId: { in: Array.map(shared, ({ sourceChannelId }) => sourceChannelId) },
    },
    select: { sourceChannelId: true, sharedWithTeamIds: true },
  });
  const storedTeams = HashMap.fromIterable(
    Array.map(stored, ({ sourceChannelId, sharedWithTeamIds }) => [
      sourceChannelId,
      sharedWithTeamIds,
    ]),
  );
  const firstSeen = Array.filterMap(stored, ({ sourceChannelId, sharedWithTeamIds }) =>
    Option.liftPredicate(sourceChannelId, () => Array.isEmptyReadonlyArray(sharedWithTeamIds)),
  );

  yield* Effect.annotateCurrentSpan({ "slack_import.shared_first_seen": firstSeen.length });
  yield* db.chatImportChannel
    .updateMany({
      where: {
        importId,
        sourceChannelId: { in: firstSeen },
        import: { is: { circlesConfirmedAt: null } },
      },
      data: { reconnectAfterImport: true },
    })
    .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(firstSeen)));

  yield* Effect.forEach(
    shared,
    ({ sourceChannelId, sharedWithTeamIds }) =>
      db.chatImportChannel.updateMany({
        where: { importId, sourceChannelId },
        data: {
          sharedWithTeamIds: pipe(
            Option.getOrElse(HashMap.get(storedTeams, sourceChannelId), () => []),
            Array.appendAll(sharedWithTeamIds),
            Array.dedupe,
            Array.sort(Order.string),
          ),
        },
      }),
    { concurrency: CHANNEL_SHARING_WRITE_CONCURRENCY, discard: true },
  );

  return shared.length;
});

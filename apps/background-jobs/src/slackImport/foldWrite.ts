import type { FoldChannelText } from "#slackImport/foldContent";
import type { FoldPayload } from "#slackImport/foldPayload";
import type { FoldPlan, FoldRow } from "#slackImport/foldPlan";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import {
  Array,
  Clock,
  Duration,
  Effect,
  HashMap,
  HashSet,
  Option,
  Predicate,
  pipe,
  Schedule,
  Schema,
} from "effect";
import { resolvePromotionAuthor } from "#slackImport/authorResolver";
import { buildFoldPayload, sameUploads } from "#slackImport/foldPayload";
import { FILE_SELECT } from "#slackImport/promotion";

export class SlackChannelFoldConflict extends Schema.TaggedError<SlackChannelFoldConflict>()(
  "SlackChannelFoldConflict",
  { channelId: Schema.String },
) {}

export class SlackChannelFoldInvalidContent extends Schema.TaggedError<SlackChannelFoldInvalidContent>()(
  "SlackChannelFoldInvalidContent",
  { channelId: Schema.String },
) {}

export class SlackChannelFoldStale extends Schema.TaggedError<SlackChannelFoldStale>()(
  "SlackChannelFoldStale",
  { channelId: Schema.String },
) {}

export interface FoldChannelTarget extends FoldChannelText {
  readonly id: string;
  readonly slackChannelId: string;
}

const SLACK_FOLD_TRANSACTION_TIMEOUT = Duration.minutes(2);

const FOLD_STALE_RETRY = Schedule.spaced(Duration.millis(50)).pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(3)),
);

const LockedRows = Schema.Array(Schema.Struct({ id: Schema.String }));

const resolveFoldAuthors = (rows: ReadonlyArray<FoldRow>) =>
  Effect.forEach(
    pipe(
      Array.map(rows, ({ author }) => author),
      Array.dedupeWith((left, right) => left.id === right.id),
    ),
    (person) =>
      resolvePromotionAuthor(person).pipe(
        Effect.map(({ authorId }) => [person.id, authorId] as const),
      ),
  ).pipe(Effect.map(HashMap.fromIterable));

const countLockedRows = Effect.fn("slackImport.countLockedFoldRows")(function* (query: Prisma.Sql) {
  const db = yield* PrismaService;

  const rows = yield* db.$queryRaw(query);

  return (yield* Schema.decodeUnknown(LockedRows)(rows).pipe(Effect.orDie)).length;
});

interface LoadFoldFilesOptions {
  readonly importId: string;
  readonly slackChannelId: string;
  readonly messageIds: HashSet.HashSet<string>;
}

const loadFoldFiles = Effect.fn("slackImport.loadFoldFiles")(function* ({
  importId,
  slackChannelId,
  messageIds,
}: LoadFoldFilesOptions) {
  const db = yield* PrismaService;

  const files = yield* db.slackArchiveMessageFile.findMany({
    where: { importId, message: { is: { slackChannelId } } },
    select: FILE_SELECT,
  });

  return Array.filter(files, ({ messageId }) => HashSet.has(messageIds, messageId));
});

interface PrepareFoldOptions {
  readonly importId: string;
  readonly channel: FoldChannelTarget;
  readonly plan: FoldPlan;
  readonly messageIds: HashSet.HashSet<string>;
  readonly authors: HashMap.HashMap<string, string>;
}

const prepareFold = Effect.fn("slackImport.prepareFold")(function* ({
  importId,
  channel,
  plan,
  messageIds,
  authors,
}: PrepareFoldOptions) {
  const db = yield* PrismaService;

  const stored = yield* db.slackArchiveMessage.findMany({
    where: { importId, slackChannelId: channel.slackChannelId, promotedAt: null },
    select: { id: true, content: true, plainText: true, createdAt: true, pinned: true },
  });
  const messages = HashMap.fromIterable(
    pipe(
      stored,
      Array.filter(({ id }) => HashSet.has(messageIds, id)),
      Array.map((row) => [row.id, row] as const),
    ),
  );

  if (HashMap.size(messages) !== HashSet.size(messageIds)) {
    return yield* new SlackChannelFoldConflict({ channelId: channel.slackChannelId });
  }

  const files = yield* loadFoldFiles({
    importId,
    slackChannelId: channel.slackChannelId,
    messageIds,
  });
  const payload = yield* buildFoldPayload({ channel, plan, messages, files, authors });

  if (Option.isNone(payload)) {
    return yield* new SlackChannelFoldInvalidContent({ channelId: channel.slackChannelId });
  }

  return payload.value;
});

interface CommitFoldOptions {
  readonly importId: string;
  readonly teamId: string;
  readonly channel: FoldChannelTarget;
  readonly messageIds: HashSet.HashSet<string>;
  readonly payload: FoldPayload;
  readonly promotedAt: Date;
}

const commitFold = Effect.fn("slackImport.commitFold")(function* ({
  importId,
  teamId,
  channel,
  messageIds,
  payload,
  promotedAt,
}: CommitFoldOptions) {
  const db = yield* PrismaService;

  const { post, links, uploads, slackFileIds } = payload;

  yield* db.$queryRaw(Prisma.sql`SELECT "id" FROM "Team" WHERE "id" = ${teamId} FOR NO KEY UPDATE`);

  const open = yield* countLockedRows(
    Prisma.sql`SELECT "id" FROM "SlackImportChannel" WHERE "id" = ${channel.id} AND "foldedPostId" IS NULL AND "foldSkipReason" IS NULL FOR UPDATE`,
  );
  const unpromoted = yield* countLockedRows(
    Prisma.sql`SELECT "id" FROM "SlackArchiveMessage" WHERE "id" = ANY(${Array.fromIterable(messageIds)}::text[]) AND "promotedAt" IS NULL ORDER BY "id" FOR UPDATE`,
  );

  if (open === 0 || unpromoted !== HashSet.size(messageIds)) {
    return yield* new SlackChannelFoldConflict({ channelId: channel.slackChannelId });
  }

  const files = yield* loadFoldFiles({
    importId,
    slackChannelId: channel.slackChannelId,
    messageIds,
  });

  if (!sameUploads(files, payload.files)) {
    return yield* new SlackChannelFoldStale({ channelId: channel.slackChannelId });
  }

  yield* db.teamMessageBoardPost.create({
    data: {
      id: post.id,
      title: post.title,
      content: post.content,
      teamId,
      authorId: post.authorId,
      createdAt: post.createdAt,
      updatedAt: post.createdAt,
      commentCount: payload.replies,
      eventCount: payload.replies,
    },
  });
  yield* db.teamMessageBoardEvent.create({
    data: {
      id: post.eventId,
      teamId,
      postId: post.id,
      sortPath: post.eventId,
      activitySortPath: post.activitySortPath,
    },
  });
  yield* db.teamMessageBoardPostComment.createMany({ data: payload.comments });
  yield* db.teamMessageBoardPostEvent.createMany({ data: payload.events });
  yield* db.slackArchiveMessage.update({
    where: { id: post.messageId },
    data: { postId: post.id, promotedAt },
  });
  yield* db.$executeRaw(Prisma.sql`
    UPDATE "SlackArchiveMessage" AS m
    SET "commentId" = v.comment_id, "promotedAt" = ${promotedAt}::timestamp(3)
    FROM unnest(${links.messageIds}::text[], ${links.commentIds}::text[]) AS v(message_id, comment_id)
    WHERE m."id" = v.message_id
  `);
  yield* db
    .$executeRaw(
      Prisma.sql`
        UPDATE "fileUploads" AS f
        SET "uploadLocation" = v.upload_location::"UploadLocation",
          "locationId" = v.location_id,
          "updatedAt" = (now() AT TIME ZONE 'UTC')
        FROM unnest(
          ${uploads.fileUploadIds}::text[],
          ${uploads.uploadLocations}::text[],
          ${uploads.locationIds}::text[]
        ) AS v(id, upload_location, location_id)
        WHERE f."id" = v.id
      `,
    )
    .pipe(Effect.when(() => uploads.fileUploadIds.length > 0));
  yield* db
    .$executeRaw(
      Prisma.sql`
        UPDATE "SlackImportFile"
        SET "priority" = 0, "updatedAt" = (now() AT TIME ZONE 'UTC')
        WHERE "importId" = ${importId}
          AND "status" = 'pending'
          AND "slackFileId" = ANY(${slackFileIds}::text[])
      `,
    )
    .pipe(Effect.when(() => slackFileIds.length > 0));
  yield* db.slackImportChannel.update({
    where: { id: channel.id },
    data: { foldedPostId: post.id },
  });
  yield* db.slackImport.update({
    where: { id: importId },
    data: { channelsFolded: { increment: 1 } },
  });
  yield* db.team.update({
    where: { id: teamId },
    data: { postCount: { increment: 1 }, eventCount: { increment: 1 } },
  });
  yield* db.team.updateMany({
    where: {
      id: teamId,
      OR: [{ latestActivityId: null }, { latestActivityId: { lt: post.activitySortPath } }],
    },
    data: { latestActivityId: post.activitySortPath },
  });
});

interface FoldChannelOptions {
  readonly importId: string;
  readonly teamId: string;
  readonly channel: FoldChannelTarget;
  readonly plan: FoldPlan;
}

export const foldChannel = Effect.fn("slackImport.foldChannel")(function* ({
  importId,
  teamId,
  channel,
  plan,
}: FoldChannelOptions) {
  const db = yield* PrismaService;

  const rows = [plan.kickoff, ...Array.map(plan.entries, ({ row }) => row)];
  const messageIds = HashSet.fromIterable(Array.map(rows, ({ id }) => id));
  const authors = yield* resolveFoldAuthors(rows);
  const promotedAt = new Date(yield* Clock.currentTimeMillis);
  const payload = yield* prepareFold({ importId, channel, plan, messageIds, authors }).pipe(
    Effect.tap((prepared) =>
      db.$transaction(
        commitFold({ importId, teamId, channel, messageIds, payload: prepared, promotedAt }),
        { timeout: Duration.toMillis(SLACK_FOLD_TRANSACTION_TIMEOUT) },
      ),
    ),
    Effect.retry({
      schedule: FOLD_STALE_RETRY,
      while: Predicate.isTagged("SlackChannelFoldStale"),
    }),
  );

  yield* Effect.annotateCurrentSpan({
    "slack_import.fold.replies": payload.replies,
    "slack_import.fold.uploads": payload.uploads.fileUploadIds.length,
  });

  return {
    postId: payload.post.id,
    replies: payload.replies,
    botReplies: payload.botReplies,
    memberReplied: payload.memberReplied,
  };
});

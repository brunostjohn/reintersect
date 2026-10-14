import type { FoldChannelText } from "#chatImport/foldContent";
import type { FoldPayload } from "#chatImport/foldPayload";
import type { FoldPlan, FoldRow } from "#chatImport/foldPlan";
import { PrismaService } from "@reintersect/database";
import { writeConversationSurface } from "@reintersect/database/circleChat/prisma";
import { Prisma } from "@reintersect/database/generatedClient";
import { surfaceTitle } from "@reintersect/zero/mutations";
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
import { resolvePromotionAuthor } from "#chatImport/authorResolver";
import { buildFoldPayload, sameUploads } from "#chatImport/foldPayload";
import { FILE_SELECT } from "#chatImport/promotion";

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
  readonly sourceChannelId: string;
}

const CHAT_IMPORT_FOLD_TRANSACTION_TIMEOUT = Duration.minutes(2);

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

const countLockedRows = Effect.fn("chatImport.countLockedFoldRows")(function* (query: Prisma.Sql) {
  const db = yield* PrismaService;

  const rows = yield* db.$queryRaw(query);

  return (yield* Schema.decodeUnknown(LockedRows)(rows).pipe(Effect.orDie)).length;
});

interface LoadFoldFilesOptions {
  readonly importId: string;
  readonly sourceChannelId: string;
  readonly messageIds: HashSet.HashSet<string>;
}

const loadFoldFiles = Effect.fn("chatImport.loadFoldFiles")(function* ({
  importId,
  sourceChannelId,
  messageIds,
}: LoadFoldFilesOptions) {
  const db = yield* PrismaService;

  const files = yield* db.chatArchiveMessageFile.findMany({
    where: { importId, message: { is: { sourceChannelId } } },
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

const prepareFold = Effect.fn("chatImport.prepareFold")(function* ({
  importId,
  channel,
  plan,
  messageIds,
  authors,
}: PrepareFoldOptions) {
  const db = yield* PrismaService;

  const stored = yield* db.chatArchiveMessage.findMany({
    where: { importId, sourceChannelId: channel.sourceChannelId, promotedAt: null },
    select: {
      id: true,
      provider: true,
      content: true,
      plainText: true,
      createdAt: true,
      pinned: true,
    },
  });
  const messages = HashMap.fromIterable(
    pipe(
      stored,
      Array.filter(({ id }) => HashSet.has(messageIds, id)),
      Array.map((row) => [row.id, row] as const),
    ),
  );

  if (HashMap.size(messages) !== HashSet.size(messageIds)) {
    return yield* new SlackChannelFoldConflict({ channelId: channel.sourceChannelId });
  }

  const files = yield* loadFoldFiles({
    importId,
    sourceChannelId: channel.sourceChannelId,
    messageIds,
  });
  const payload = yield* buildFoldPayload({ channel, plan, messages, files, authors });

  if (Option.isNone(payload)) {
    return yield* new SlackChannelFoldInvalidContent({ channelId: channel.sourceChannelId });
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
  readonly materialize: boolean;
}

const commitFold = Effect.fn("chatImport.commitFold")(function* ({
  importId,
  teamId,
  channel,
  messageIds,
  payload,
  promotedAt,
  materialize,
}: CommitFoldOptions) {
  const db = yield* PrismaService;

  const { post, links, uploads, sourceFileIds } = payload;

  yield* db.$queryRaw(Prisma.sql`SELECT "id" FROM "Team" WHERE "id" = ${teamId} FOR NO KEY UPDATE`);

  const open = yield* countLockedRows(
    Prisma.sql`SELECT "id" FROM "ChatImportChannel" WHERE "id" = ${channel.id} AND "foldedPostId" IS NULL AND "foldSkipReason" IS NULL FOR UPDATE`,
  );
  const unpromoted = yield* countLockedRows(
    Prisma.sql`SELECT "id" FROM "ChatArchiveMessage" WHERE "id" = ANY(${Array.fromIterable(messageIds)}::text[]) AND "promotedAt" IS NULL ORDER BY "id" FOR UPDATE`,
  );

  if (open === 0 || unpromoted !== HashSet.size(messageIds)) {
    return yield* new SlackChannelFoldConflict({ channelId: channel.sourceChannelId });
  }

  const files = yield* loadFoldFiles({
    importId,
    sourceChannelId: channel.sourceChannelId,
    messageIds,
  });

  if (!sameUploads(files, payload.files)) {
    return yield* new SlackChannelFoldStale({ channelId: channel.sourceChannelId });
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
  yield* db.teamMessageBoardPostComment.createMany({
    data: Array.map(payload.comments, (comment) => ({ ...comment, teamId })),
  });
  yield* db.teamMessageBoardPostEvent.createMany({ data: payload.events });
  yield* writeConversationSurface({
    postId: post.id,
    title: surfaceTitle({ title: post.title, aiGeneratedTitle: null }),
    feedEventId: Option.some(post.eventId),
  });
  yield* db.chatArchiveMessage.update({
    where: { id: post.messageId },
    data: { postId: post.id, promotedAt, ...(materialize ? { materializedAt: promotedAt } : {}) },
  });
  yield* db.$executeRaw(Prisma.sql`
    UPDATE "ChatArchiveMessage" AS m
    SET "commentId" = v.comment_id, "promotedAt" = ${promotedAt}::timestamp(3)
    FROM unnest(${links.messageIds}::text[], ${links.commentIds}::text[]) AS v(message_id, comment_id)
    WHERE m."id" = v.message_id
  `);
  yield* db.chatArchiveMessage
    .updateMany({
      where: { id: { in: [...links.messageIds] } },
      data: { materializedAt: promotedAt },
    })
    .pipe(Effect.when(() => materialize));
  yield* db
    .$executeRaw(
      Prisma.sql`
        UPDATE "fileUploads" AS f
        SET "uploadLocation" = v.upload_location::"UploadLocation",
          "locationId" = v.location_id,
          "teamId" = ${teamId},
          "commentId" = CASE WHEN v.upload_location = 'Comment' THEN v.location_id END,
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
        UPDATE "ChatImportFile"
        SET "priority" = 0, "updatedAt" = (now() AT TIME ZONE 'UTC')
        WHERE "importId" = ${importId}
          AND "status" = 'pending'
          AND "sourceFileId" = ANY(${sourceFileIds}::text[])
      `,
    )
    .pipe(Effect.when(() => sourceFileIds.length > 0));
  yield* db.chatImportChannel.update({
    where: { id: channel.id },
    data: { foldedPostId: post.id },
  });
  yield* db.chatImport.update({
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
  readonly materialize?: boolean;
}

export const foldChannel = Effect.fn("chatImport.foldChannel")(function* ({
  importId,
  teamId,
  channel,
  plan,
  materialize = false,
}: FoldChannelOptions) {
  const db = yield* PrismaService;

  const rows = [plan.kickoff, ...Array.map(plan.entries, ({ row }) => row)];
  const messageIds = HashSet.fromIterable(Array.map(rows, ({ id }) => id));
  const authors = yield* resolveFoldAuthors(rows);
  const promotedAt = new Date(yield* Clock.currentTimeMillis);
  const payload = yield* prepareFold({ importId, channel, plan, messageIds, authors }).pipe(
    Effect.tap((prepared) =>
      db.$transaction(
        commitFold({
          importId,
          teamId,
          channel,
          messageIds,
          payload: prepared,
          promotedAt,
          materialize,
        }),
        { timeout: Duration.toMillis(CHAT_IMPORT_FOLD_TRANSACTION_TIMEOUT) },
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

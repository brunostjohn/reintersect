import type { FoldChannelText } from "#slackImport/foldContent";
import type { FoldEntry, FoldPlan, FoldRow } from "#slackImport/foldPlan";
import type { PromotedReplyDocument } from "#slackImport/promotionContent";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { buildSortPath, deterministicUlid } from "@reintersect/database/ulid";
import { slugifyPostTitle } from "@reintersect/tiptap/utils";
import { Array, Clock, Duration, Effect, HashMap, Option, pipe, Schema } from "effect";
import { resolvePromotionAuthor } from "#slackImport/authorResolver";
import { SLACK_FOLD_TRANSACTION_TIMEOUT } from "#slackImport/constants";
import { buildFoldDocuments } from "#slackImport/foldContent";
import { isTopLevelKind } from "#slackImport/foldPlan";
import { FILE_SELECT, latestId, replyEventIds } from "#slackImport/promotion";

export class SlackChannelFoldConflict extends Schema.TaggedError<SlackChannelFoldConflict>()(
  "SlackChannelFoldConflict",
  { channelId: Schema.String },
) {}

export class SlackChannelFoldInvalidContent extends Schema.TaggedError<SlackChannelFoldInvalidContent>()(
  "SlackChannelFoldInvalidContent",
  { channelId: Schema.String },
) {}

export interface FoldChannelTarget extends FoldChannelText {
  readonly id: string;
  readonly slackChannelId: string;
}

interface Placement {
  readonly commentId: string;
  readonly eventId: string;
  readonly sortPath: string;
}

interface PlacedComment extends Placement {
  readonly messageId: string;
  readonly content: PromotedReplyDocument["content"];
  readonly createdAt: Date;
  readonly author: FoldRow["author"];
  readonly parent: Option.Option<Placement>;
}

interface PlaceCommentsOptions {
  readonly entries: ReadonlyArray<FoldEntry>;
  readonly eventIds: ReadonlyArray<string>;
  readonly documents: HashMap.HashMap<string, PromotedReplyDocument["content"]>;
}

const placeComments = ({ entries, eventIds, documents }: PlaceCommentsOptions) =>
  Array.reduce(
    Array.zip(entries, eventIds),
    {
      comments: Array.empty<PlacedComment>(),
      parents: HashMap.empty<string, Placement>(),
    },
    (state, [{ row, parentTs }, eventId]) => {
      const parent = Option.flatMap(parentTs, (ts) => HashMap.get(state.parents, ts));
      const placement: Placement = {
        commentId: createId(),
        eventId,
        sortPath: Option.match(parent, {
          onNone: () => eventId,
          onSome: ({ sortPath }) => buildSortPath(sortPath, eventId),
        }),
      };
      const comment: PlacedComment = {
        ...placement,
        messageId: row.id,
        content: HashMap.unsafeGet(documents, row.id),
        createdAt: row.createdAt,
        author: row.author,
        parent,
      };

      return {
        comments: Array.append(state.comments, comment),
        parents: isTopLevelKind(row.kind)
          ? HashMap.set(state.parents, row.ts, placement)
          : state.parents,
      };
    },
  ).comments;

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
  const authors = yield* resolveFoldAuthors(rows);
  const authorOf = (row: Pick<FoldRow, "author">) => HashMap.unsafeGet(authors, row.author.id);
  const messageIds = Array.map(rows, ({ id }) => id);
  const promotedAt = new Date(yield* Clock.currentTimeMillis);
  const conflict = new SlackChannelFoldConflict({ channelId: channel.slackChannelId });

  return yield* db.$transaction(
    Effect.gen(function* () {
      yield* db.$queryRaw(Prisma.sql`SELECT "id" FROM "Team" WHERE "id" = ${teamId} FOR UPDATE`);
      yield* db.$queryRaw(
        Prisma.sql`SELECT "id" FROM "SlackImportChannel" WHERE "id" = ${channel.id} FOR UPDATE`,
      );
      yield* db.$queryRaw(
        Prisma.sql`SELECT "id" FROM "SlackArchiveMessage" WHERE "id" IN (${Prisma.join(messageIds)}) ORDER BY "id" FOR UPDATE`,
      );

      const open = yield* db.slackImportChannel.count({
        where: { id: channel.id, foldedPostId: null, foldSkipReason: null },
      });
      const stored = yield* db.slackArchiveMessage.findMany({
        where: { id: { in: messageIds }, promotedAt: null },
        select: { id: true, content: true, plainText: true, createdAt: true, pinned: true },
      });

      if (open === 0 || stored.length !== messageIds.length) return yield* conflict;

      const byId = HashMap.fromIterable(Array.map(stored, (row) => [row.id, row] as const));
      const files = yield* db.slackArchiveMessageFile.findMany({
        where: { messageId: { in: messageIds } },
        select: FILE_SELECT,
      });
      const documents = yield* buildFoldDocuments({
        channel,
        kickoff: HashMap.unsafeGet(byId, plan.kickoff.id),
        replies: Array.map(plan.entries, ({ row }) => HashMap.unsafeGet(byId, row.id)),
        files,
        pinned: Array.filter(stored, ({ pinned }) => pinned),
      });

      if (Option.isNone(documents)) {
        return yield* new SlackChannelFoldInvalidContent({ channelId: channel.slackChannelId });
      }

      const { title, content, replies: replyDocuments } = documents.value;
      const replyContent = HashMap.fromIterable(
        Array.map(replyDocuments, ({ messageId, content: reply }) => [messageId, reply] as const),
      );
      const entries = Array.filter(plan.entries, ({ row }) => HashMap.has(replyContent, row.id));
      const createdMs = plan.startedAt.getTime();
      const postSlug = yield* slugifyPostTitle(title);
      const postEventId = deterministicUlid(createdMs, `slack-fold:${plan.kickoff.id}`);
      const postId = `${postSlug}-${postEventId.slice(-8).toLowerCase()}`;
      const eventIds = replyEventIds(
        postEventId,
        Array.map(entries, ({ row }) => row),
      );
      const activitySortPath = Option.getOrElse(Array.last(eventIds), () => postEventId);
      const comments = placeComments({ entries, eventIds, documents: replyContent });
      const team = yield* db.team.findUniqueOrThrow({
        where: { id: teamId },
        select: { latestActivityId: true },
      });

      yield* db.teamMessageBoardPost.create({
        data: {
          id: postId,
          title,
          content,
          teamId,
          authorId: authorOf(plan.kickoff),
          createdAt: plan.startedAt,
          updatedAt: plan.startedAt,
          commentCount: comments.length,
          eventCount: comments.length,
        },
      });
      yield* db.teamMessageBoardEvent.create({
        data: { id: postEventId, teamId, postId, sortPath: postEventId, activitySortPath },
      });
      yield* db.teamMessageBoardPostComment.createMany({
        data: Array.map(comments, (comment) => ({
          id: comment.commentId,
          content: comment.content,
          postId,
          createdAt: comment.createdAt,
          updatedAt: comment.createdAt,
          authorId: authorOf(comment),
          repliesToId: Option.getOrNull(Option.map(comment.parent, ({ commentId }) => commentId)),
        })),
      });
      yield* db.teamMessageBoardPostEvent.createMany({
        data: Array.map(comments, (comment) => ({
          id: comment.eventId,
          kind: "reply" as const,
          rootPostId: postId,
          parentId: Option.getOrNull(Option.map(comment.parent, ({ eventId }) => eventId)),
          sortPath: comment.sortPath,
          replyId: comment.commentId,
        })),
      });

      const locations = [
        { messageId: plan.kickoff.id, uploadLocation: "Post" as const, locationId: postId },
        ...Array.map(comments, ({ commentId, messageId }) => ({
          messageId,
          uploadLocation: "Comment" as const,
          locationId: commentId,
        })),
      ];

      yield* Effect.forEach(locations, ({ messageId, uploadLocation, locationId }) => {
        const uploadIds = pipe(
          files,
          Array.filter((file) => file.messageId === messageId && file.status === "uploaded"),
          Array.filterMap(({ fileUploadId }) => Option.fromNullable(fileUploadId)),
        );

        return Effect.when(
          db.fileUpload.updateMany({
            where: { id: { in: uploadIds } },
            data: { uploadLocation, locationId },
          }),
          () => uploadIds.length > 0,
        );
      });

      const linked = yield* Effect.forEach(
        [
          { id: plan.kickoff.id, link: { postId } },
          ...Array.map(comments, ({ commentId, messageId }) => ({
            id: messageId,
            link: { commentId },
          })),
        ],
        ({ id, link }) =>
          db.slackArchiveMessage.updateMany({
            where: { id, promotedAt: null },
            data: { ...link, promotedAt },
          }),
      );
      const claimed = yield* db.slackImportChannel.updateMany({
        where: { id: channel.id, foldedPostId: null, foldSkipReason: null },
        data: { foldedPostId: postId },
      });

      if (claimed.count !== 1 || Array.some(linked, ({ count }) => count !== 1)) {
        return yield* conflict;
      }

      yield* db.slackImportFile.updateMany({
        where: {
          importId,
          status: "pending",
          slackFileId: { in: Array.map(files, ({ slackFileId }) => slackFileId) },
        },
        data: { priority: 0 },
      });
      yield* db.slackImport.update({
        where: { id: importId },
        data: { channelsFolded: { increment: 1 } },
      });
      yield* db.team.update({
        where: { id: teamId },
        data: {
          postCount: { increment: 1 },
          eventCount: { increment: 1 },
          latestActivityId: latestId(team.latestActivityId, activitySortPath),
        },
      });

      return {
        postId,
        replies: comments.length,
        botReplies: Array.filter(comments, ({ author }) => author.isBot).length,
        memberReplied: Array.some(comments, ({ author }) => author.matchedMemberId !== null),
      };
    }),
    { timeout: Duration.toMillis(SLACK_FOLD_TRANSACTION_TIMEOUT) },
  );
});

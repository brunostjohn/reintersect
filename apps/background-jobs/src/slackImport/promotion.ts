import type { PromotionAuthorSource } from "#slackImport/authorResolver";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { decodeUlidTime, deterministicUlid, withUlidTimestamp } from "@reintersect/database/ulid";
import { slugifyPostTitle } from "@reintersect/tiptap/utils";
import { Array, Clock, Effect, HashMap, Option, Order, pipe, Schema } from "effect";
import { resolvePromotionAuthor } from "#slackImport/authorResolver";
import { PROMOTION_THREADS_PER_JOB } from "#slackImport/constants";
import { buildThreadDocuments } from "#slackImport/promotionContent";

export class SlackThreadPromotionConflict extends Schema.TaggedError<SlackThreadPromotionConflict>()(
  "SlackThreadPromotionConflict",
  { parentId: Schema.String },
) {}

export const PERSON_SELECT = {
  id: true,
  isBot: true,
  displayName: true,
  avatarUrl: true,
  matchedMemberId: true,
  actorId: true,
} as const;

const CANDIDATE_SELECT = {
  id: true,
  slackChannelId: true,
  ts: true,
  threadTs: true,
  createdAt: true,
  author: { select: PERSON_SELECT },
} as const;

interface ThreadMessage {
  readonly id: string;
  readonly createdAt: Date;
  readonly author: PromotionAuthorSource;
}

export interface PromotionThread {
  readonly parent: ThreadMessage;
  readonly replies: ReadonlyArray<ThreadMessage>;
}

export interface PromotionCursor {
  readonly afterCreatedAt: string;
  readonly afterId: string;
}

interface LoadPromotionCandidatesOptions {
  readonly importId: string;
  readonly teamId: string;
  readonly after: Option.Option<PromotionCursor>;
}

const afterCursor = (after: Option.Option<PromotionCursor>) =>
  Option.match(after, {
    onNone: () => ({}),
    onSome: ({ afterCreatedAt, afterId }) => ({
      OR: [
        { createdAt: { gt: new Date(afterCreatedAt) } },
        { createdAt: new Date(afterCreatedAt), id: { gt: afterId } },
      ],
    }),
  });

export const loadPromotionCandidates = Effect.fn("slackImport.loadPromotionCandidates")(function* ({
  importId,
  teamId,
  after,
}: LoadPromotionCandidatesOptions) {
  const db = yield* PrismaService;

  const folding = yield* db.slackImportChannel.findMany({
    where: { importId, decision: "fold", foldSkipReason: null },
    select: { slackChannelId: true },
  });
  const parents = yield* db.slackArchiveMessage.findMany({
    where: {
      importId,
      teamId,
      kind: "threadParent",
      promotedAt: null,
      author: { isBot: false },
      slackChannelId: { notIn: Array.map(folding, ({ slackChannelId }) => slackChannelId) },
      ...afterCursor(after),
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: PROMOTION_THREADS_PER_JOB,
    select: CANDIDATE_SELECT,
  });
  const children = yield* db.slackArchiveMessage.findMany({
    where: {
      importId,
      kind: { in: ["threadReply", "broadcast"] },
      promotedAt: null,
      author: { isBot: false },
      OR: Array.map(parents, ({ slackChannelId, ts }) => ({ slackChannelId, threadTs: ts })),
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: CANDIDATE_SELECT,
  });

  const threads = Array.filterMap(parents, (parent) => {
    const replies = pipe(
      children,
      Array.filter(
        (child) => child.slackChannelId === parent.slackChannelId && child.threadTs === parent.ts,
      ),
      Array.dedupeWith((left, right) => left.ts === right.ts),
      Array.filterMap(({ id, createdAt, author }) =>
        Option.map(Option.fromNullable(author), (person) => ({ id, createdAt, author: person })),
      ),
    );

    return pipe(
      Option.fromNullable(parent.author),
      Option.filter(() => Array.isNonEmptyReadonlyArray(replies)),
      Option.map((author) => ({
        parent: { id: parent.id, createdAt: parent.createdAt, author },
        replies,
      })),
    );
  });
  const nextCursor = pipe(
    Array.last(parents),
    Option.filter(() => parents.length === PROMOTION_THREADS_PER_JOB),
    Option.map(
      (last): PromotionCursor => ({
        afterCreatedAt: last.createdAt.toISOString(),
        afterId: last.id,
      }),
    ),
  );

  return { threads, nextCursor, scanned: parents.length };
});

const resolveThreadAuthors = Effect.fn("slackImport.resolveThreadAuthors")(function* (
  thread: PromotionThread,
) {
  const people = pipe(
    [thread.parent, ...thread.replies],
    Array.map(({ author }) => author),
    Array.dedupeWith((left, right) => left.id === right.id),
  );
  const resolved = yield* Effect.forEach(people, (person) =>
    resolvePromotionAuthor(person).pipe(
      Effect.map(({ authorId }) => [person.id, authorId] as const),
    ),
  );

  return HashMap.fromIterable(resolved);
});

export const replyEventIds = (
  postEventId: string,
  replies: ReadonlyArray<Pick<ThreadMessage, "id" | "createdAt">>,
) =>
  Array.reduce(replies, Array.empty<string>(), (ids, reply) => {
    const previous = Option.getOrElse(Array.last(ids), () => postEventId);
    const candidate = deterministicUlid(reply.createdAt.getTime(), `slack-reply:${reply.id}`);

    return Array.append(
      ids,
      candidate > previous ? candidate : withUlidTimestamp(candidate, decodeUlidTime(previous) + 1),
    );
  });

export const latestId = (current: string | null, candidate: string) =>
  current === null ? candidate : Order.max(Order.string)(current, candidate);

export const FILE_SELECT = {
  messageId: true,
  slackFileId: true,
  position: true,
  name: true,
  mimetype: true,
  sizeBytes: true,
  permalink: true,
  status: true,
  fileUploadId: true,
} as const;

interface PromoteThreadOptions {
  readonly importId: string;
  readonly teamId: string;
  readonly thread: PromotionThread;
}

export const promoteThread = Effect.fn("slackImport.promoteThread")(
  function* ({ importId, teamId, thread }: PromoteThreadOptions) {
    const db = yield* PrismaService;

    yield* Effect.annotateCurrentSpan({
      "slack_import.id": importId,
      "slack_import.parent_id": thread.parent.id,
    });
    const authors = yield* resolveThreadAuthors(thread);
    const authorOf = (message: ThreadMessage) => HashMap.unsafeGet(authors, message.author.id);
    const messageIds = [thread.parent.id, ...Array.map(thread.replies, ({ id }) => id)];
    const promotedAt = new Date(yield* Clock.currentTimeMillis);

    const promoted = yield* db.$transaction(
      Effect.gen(function* () {
        yield* db.$queryRaw(Prisma.sql`SELECT "id" FROM "Team" WHERE "id" = ${teamId} FOR UPDATE`);
        yield* db.$queryRaw(
          Prisma.sql`SELECT "id" FROM "SlackArchiveMessage" WHERE "id" IN (${Prisma.join(messageIds)}) ORDER BY "id" FOR UPDATE`,
        );

        const rows = yield* db.slackArchiveMessage.findMany({
          where: { id: { in: messageIds }, promotedAt: null },
          select: { id: true, content: true, plainText: true, createdAt: true },
        });
        const byId = HashMap.fromIterable(Array.map(rows, (row) => [row.id, row] as const));
        const replies = Array.filter(thread.replies, ({ id }) => HashMap.has(byId, id));

        if (!HashMap.has(byId, thread.parent.id) || replies.length === 0) {
          return Option.none();
        }

        const files = yield* db.slackArchiveMessageFile.findMany({
          where: { messageId: { in: messageIds } },
          select: FILE_SELECT,
        });
        const documents = yield* buildThreadDocuments({
          parent: HashMap.unsafeGet(byId, thread.parent.id),
          replies: Array.map(replies, ({ id }) => HashMap.unsafeGet(byId, id)),
          files,
        });

        if (Option.isNone(documents)) {
          yield* Effect.annotateCurrentSpan({ "slack_import.skip_reason": "invalid_content" });
          return Option.none();
        }

        const { title, content, replies: replyDocuments } = documents.value;
        const promotedReplies = Array.filter(replies, ({ id }) =>
          Array.some(replyDocuments, ({ messageId }) => messageId === id),
        );
        const createdMs = thread.parent.createdAt.getTime();
        const postSlug = yield* slugifyPostTitle(title);
        const postEventId = deterministicUlid(createdMs, `slack-post:${thread.parent.id}`);
        const postId = `${postSlug}-${postEventId.slice(-8).toLowerCase()}`;
        const eventIds = replyEventIds(postEventId, promotedReplies);
        const activitySortPath = Option.getOrElse(Array.last(eventIds), () => postEventId);
        const comments = Array.map(
          Array.zip(promotedReplies, replyDocuments),
          ([reply, document]) => ({
            id: createId(),
            messageId: reply.id,
            content: document.content,
            createdAt: reply.createdAt,
            authorId: authorOf(reply),
          }),
        );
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
            authorId: authorOf(thread.parent),
            createdAt: thread.parent.createdAt,
            updatedAt: thread.parent.createdAt,
            commentCount: comments.length,
            eventCount: comments.length,
          },
        });
        yield* db.teamMessageBoardEvent.create({
          data: { id: postEventId, teamId, postId, sortPath: postEventId, activitySortPath },
        });
        yield* db.teamMessageBoardPostComment.createMany({
          data: Array.map(comments, (comment) => ({
            id: comment.id,
            content: comment.content,
            postId,
            createdAt: comment.createdAt,
            updatedAt: comment.createdAt,
            authorId: comment.authorId,
          })),
        });
        yield* db.teamMessageBoardPostEvent.createMany({
          data: Array.map(Array.zip(comments, eventIds), ([comment, id]) => ({
            id,
            kind: "reply" as const,
            rootPostId: postId,
            sortPath: id,
            replyId: comment.id,
          })),
        });

        const locations = [
          { messageId: thread.parent.id, uploadLocation: "Post" as const, locationId: postId },
          ...Array.map(comments, ({ id, messageId }) => ({
            messageId,
            uploadLocation: "Comment" as const,
            locationId: id,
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
            { id: thread.parent.id, link: { postId } },
            ...Array.map(comments, ({ id, messageId }) => ({
              id: messageId,
              link: { commentId: id },
            })),
          ],
          ({ id, link }) =>
            db.slackArchiveMessage.updateMany({
              where: { id, promotedAt: null },
              data: { ...link, promotedAt },
            }),
        );

        if (Array.some(linked, ({ count }) => count !== 1)) {
          return yield* new SlackThreadPromotionConflict({ parentId: thread.parent.id });
        }

        yield* db.slackImportFile.updateMany({
          where: {
            importId,
            status: "pending",
            slackFileId: { in: Array.map(files, ({ slackFileId }) => slackFileId) },
          },
          data: { priority: 0 },
        });
        yield* db.team.update({
          where: { id: teamId },
          data: {
            postCount: { increment: 1 },
            eventCount: { increment: 1 },
            latestActivityId: latestId(team.latestActivityId, activitySortPath),
          },
        });

        return Option.some({
          postId,
          replies: comments.length,
          memberReplied: Array.some(
            promotedReplies,
            ({ author }) => author.matchedMemberId !== null,
          ),
        });
      }),
    );

    yield* Effect.annotateCurrentSpan({ "slack_import.promoted": Option.isSome(promoted) });

    return promoted;
  },
  (effect, { thread }) =>
    effect.pipe(
      Effect.catchTags({
        SlackThreadPromotionConflict: () => Effect.succeed(Option.none()),
        PrismaUniqueConstraintError: () =>
          Effect.logWarning("Skipped a Slack thread that another run promoted", {
            parentId: thread.parent.id,
          }).pipe(Effect.as(Option.none())),
      }),
    ),
);

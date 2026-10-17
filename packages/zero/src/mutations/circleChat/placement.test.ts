import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID, PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { updateTeamHead } from "@reintersect/database/turnState";
import { createUlid, deterministicUlid } from "@reintersect/database/ulid";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { documentNode, makePollNode, textDocument } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, Equal, Exit, Ref, Schema } from "effect";
import { BRUNO_CTX, createAllDbsLayer, runMutator, runTransaction } from "#__test__/index";
import { InvalidArgumentException } from "#effect/errors";
import { placeMessages } from "#mutations/circleChat/placement";
import {
  CircleChatServerLog,
  circleChatClientMutators,
  circleChatSystemMutators,
  commentClientMutators,
  type PlacementLogEntry,
  postClientMutators,
} from "#mutations/index";

const FUTURE_ACTIVITY_ID = createUlid(Date.UTC(2099, 0, 1));

const CtidRowsSchema = Schema.Tuple(Schema.Struct({ ctid: Schema.String }));

const rowCtid = Effect.fn("test.rowCtid")(function* (table: string, id: string) {
  const db = yield* PrismaService;

  const rows = yield* db.$queryRaw(
    Prisma.sql`SELECT ctid::text AS "ctid" FROM ${Prisma.raw(`"${table}"`)} WHERE "id" = ${id}`,
  );

  return Schema.decodeUnknownSync(CtidRowsSchema)(rows)[0].ctid;
});

const ensureAgentActor = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.actor.upsert({
    where: { id: CIRCLE_AGENT_ACTOR_ID },
    create: { id: CIRCLE_AGENT_ACTOR_ID, kind: "agent" },
    update: {},
  });
});

const createConversation = Effect.fn("test.createConversation")(function* (title: string) {
  const postId = createId();
  const createdAt = Date.now();

  yield* runMutator(postClientMutators.create, {
    args: {
      id: postId,
      teamSlug: "all-hands",
      title: textDocument(title),
      content: textDocument("Kick-off notes"),
      createdAt,
      eventId: createUlid(createdAt),
    },
    ctx: BRUNO_CTX,
  });

  return postId;
});

const sendMessage = Effect.fn("test.sendMessage")(function* (postId?: string) {
  const id = createId();
  const createdAt = Date.now();

  yield* runMutator(circleChatClientMutators.send, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      id,
      eventId: createUlid(createdAt),
      createdAt,
      content: textDocument("Shall we ship on Friday?"),
      postId,
      postSubscriberId: postId === undefined ? undefined : createId(),
    },
    ctx: BRUNO_CTX,
  });

  return id;
});

interface ThreadReplyOptions {
  readonly postId: string;
  readonly repliesToId: string;
}

const replyInThread = Effect.fn("test.replyInThread")(function* ({
  postId,
  repliesToId,
}: ThreadReplyOptions) {
  const id = createId();
  const createdAt = Date.now();

  yield* runMutator(commentClientMutators.create, {
    args: {
      id,
      postId,
      repliesToId,
      content: textDocument("Friday works for me"),
      createdAt,
      eventId: createUlid(createdAt),
      threadSubscriberId: createId(),
      postSubscriberId: createId(),
    },
    ctx: BRUNO_CTX,
  });

  return id;
});

const moveMessages = (messageIds: ReadonlyArray<string>, toPostId: string | null) =>
  runMutator(circleChatClientMutators.moveMessages, {
    args: { teamId: ALL_HANDS_TEAM_ID, messageIds, toPostId, correctionId: createId() },
    ctx: BRUNO_CTX,
  });

const postCounters = Effect.fn("test.postCounters")(function* (postId: string) {
  const db = yield* PrismaService;

  return yield* db.teamMessageBoardPostCounts.findUniqueOrThrow({
    where: { id: postId },
    select: { commentCount: true, eventCount: true },
  });
});

const message = Effect.fn("test.message")(function* (id: string) {
  const db = yield* PrismaService;

  return yield* db.teamMessageBoardPostComment.findUniqueOrThrow({ where: { id } });
});

describe("[zero.client] circleChat placement", () => {
  it.effect(
    "lets the machine file pending messages but never explicit or corrected ones",
    Effect.fn(
      function* () {
        const source = yield* createConversation("Launch plan");
        const target = yield* createConversation("Pricing");
        const pending = yield* sendMessage();
        const explicit = yield* sendMessage(source);
        const corrected = yield* sendMessage();
        const smallTalk = yield* sendMessage();

        yield* moveMessages([corrected], source);

        yield* runMutator(circleChatSystemMutators.applyStructuring, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            requestKey: createId(),
            newConversations: [],
            placements: [
              { messageId: pending, conversation: target },
              { messageId: explicit, conversation: target },
              { messageId: corrected, conversation: target },
              { messageId: smallTalk, conversation: "smalltalk" },
            ],
            cardUpdates: [],
            phaseChanges: [],
          },
          ctx: BRUNO_CTX,
        });

        expect(yield* message(pending)).toMatchObject({ postId: target, filing: "machine" });
        expect(yield* message(explicit)).toMatchObject({ postId: source, filing: "explicit" });
        expect(yield* message(corrected)).toMatchObject({ postId: source, filing: "corrected" });
        expect(yield* message(smallTalk)).toMatchObject({ postId: null, filing: "machine" });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "reports and logs the messages it skips when placing under the team lock",
    Effect.fn(
      function* () {
        const source = yield* createConversation("Launch plan");
        const target = yield* createConversation("Pricing");
        const pending = yield* sendMessage();
        const explicit = yield* sendMessage(source);
        const corrected = yield* sendMessage();
        const logged = yield* Ref.make<ReadonlyArray<PlacementLogEntry>>([]);
        const requestKey = createId();

        yield* moveMessages([corrected], source);

        const placed = yield* runTransaction(
          placeMessages({
            teamId: ALL_HANDS_TEAM_ID,
            messageIds: [pending, explicit, corrected],
            toPostId: target,
            filing: "machine",
            log: { source: "structurer", requestKey, actorId: null, correctionId: null },
          }).pipe(
            Effect.provideService(
              CircleChatServerLog,
              CircleChatServerLog.of({
                placements: (entries) => Ref.update(logged, (rows) => [...rows, ...entries]),
                correction: () => Effect.void,
                tombstones: () => Effect.void,
                circleTombstones: () => Effect.void,
                reactionRemovals: () => Effect.void,
                proactiveFeedback: () => Effect.void,
              }),
            ),
          ),
        );

        expect(placed.movedIds).toEqual([pending]);
        expect(placed.skipped).toEqual(
          expect.arrayContaining([
            { messageId: explicit, reason: "explicit" },
            { messageId: corrected, reason: "corrected" },
          ]),
        );
        expect(
          Array.map(yield* Ref.get(logged), ({ messageId, outcome, requestKey: key }) => ({
            messageId,
            outcome,
            key,
          })),
        ).toEqual(
          expect.arrayContaining([
            { messageId: pending, outcome: "applied", key: requestKey },
            { messageId: explicit, outcome: "skipped_explicit", key: requestKey },
            { messageId: corrected, outcome: "skipped_person", key: requestKey },
          ]),
        );
        expect(yield* message(pending)).toMatchObject({ postId: target, filing: "machine" });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "starts a machine conversation for a new key and files the messages into it",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* ensureAgentActor;

        const first = yield* sendMessage();
        const second = yield* sendMessage();
        const postId = createId();

        yield* runMutator(circleChatSystemMutators.applyStructuring, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            requestKey: createId(),
            newConversations: [{ key: "1", postId, titleText: "Friday ship date" }],
            placements: [
              { messageId: first, conversation: "new:1" },
              { messageId: second, conversation: "new:1" },
            ],
            cardUpdates: [],
            phaseChanges: [],
          },
          ctx: BRUNO_CTX,
        });

        const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: postId } });
        const card = yield* db.conversationCard.findUniqueOrThrow({ where: { id: postId } });
        const feedEvent = yield* db.teamMessageBoardEvent.findUnique({ where: { postId } });
        const anchor = yield* db.circleStreamEntry.findUnique({ where: { postId } });

        expect(post).toMatchObject({
          fromChat: true,
          authorId: CIRCLE_AGENT_ACTOR_ID,
          legacyCommentCount: 0,
          legacyEventCount: 0,
        });
        expect((yield* postCounters(postId)).commentCount).toBe(2);
        expect(card).toMatchObject({ titleText: "Friday ship date", titleSource: "machine" });
        expect(feedEvent).toBeNull();
        expect(anchor).toBeNull();
        expect(yield* message(first)).toMatchObject({ postId, filing: "machine" });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "moves a thread with its replies and keeps events and counters consistent",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const source = yield* createConversation("Launch plan");
        const target = yield* createConversation("Pricing");
        const root = yield* sendMessage(source);
        const child = yield* replyInThread({ postId: source, repliesToId: root });
        const sourceBefore = yield* postCounters(source);
        const targetBefore = yield* postCounters(target);

        yield* moveMessages([root], target);

        const rootRow = yield* message(root);
        const childRow = yield* message(child);
        const rootEventId = deterministicUlid(rootRow.createdAt.getTime(), root);
        const childEventId = deterministicUlid(childRow.createdAt.getTime(), child);
        const rootEvent = yield* db.teamMessageBoardPostEvent.findUniqueOrThrow({
          where: { replyId: root },
        });
        const childEvent = yield* db.teamMessageBoardPostEvent.findUniqueOrThrow({
          where: { replyId: child },
        });
        const activities = yield* db.teamMessageBoardActivity.findMany({
          where: { replyId: { in: [root, child] } },
        });

        expect(rootRow).toMatchObject({ postId: target, filing: "corrected", repliesToId: null });
        expect(childRow).toMatchObject({ postId: target, filing: "corrected", repliesToId: root });
        expect(rootEvent).toMatchObject({
          id: rootEventId,
          rootPostId: target,
          parentId: null,
          sortPath: rootEventId,
        });
        expect(childEvent).toMatchObject({
          id: childEventId,
          rootPostId: target,
          parentId: rootEventId,
          sortPath: `${rootEventId}${childEventId}`,
        });
        expect(activities.map(({ postId }) => postId)).toEqual([target, target]);
        expect(yield* postCounters(source)).toEqual({
          commentCount: sourceBefore.commentCount - 2,
          eventCount: sourceBefore.eventCount - 2,
        });
        expect(yield* postCounters(target)).toEqual({
          commentCount: targetBefore.commentCount + 2,
          eventCount: targetBefore.eventCount + 2,
        });
        expect(
          yield* db.conversationMember.findUniqueOrThrow({
            where: { postId_memberId: { postId: target, memberId: BRUNO_CTX.memberId } },
          }),
        ).toMatchObject({ participant: true });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "leaves the circle and target feed event untouched when their activity is already newer",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const source = yield* createConversation("Launch plan");
        const target = yield* createConversation("Pricing");
        const filed = yield* sendMessage(source);

        const feedEvent = yield* db.teamMessageBoardEvent.update({
          where: { postId: target },
          data: { activitySortPath: FUTURE_ACTIVITY_ID },
        });

        yield* updateTeamHead({
          teamId: ALL_HANDS_TEAM_ID,
          data: { latestActivityId: FUTURE_ACTIVITY_ID },
        });

        const before = {
          feedEvent: yield* rowCtid("TeamMessageBoardEvent", feedEvent.id),
          head: yield* rowCtid("TeamHead", ALL_HANDS_TEAM_ID),
        };

        yield* moveMessages([filed], target);

        expect(yield* message(filed)).toMatchObject({ postId: target });
        expect({
          feedEvent: yield* rowCtid("TeamMessageBoardEvent", feedEvent.id),
          head: yield* rowCtid("TeamHead", ALL_HANDS_TEAM_ID),
        }).toStrictEqual(before);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "turns a thread reply moved without its parent into an inline reply",
    Effect.fn(
      function* () {
        const source = yield* createConversation("Launch plan");
        const target = yield* createConversation("Pricing");
        const root = yield* sendMessage(source);
        const child = yield* replyInThread({ postId: source, repliesToId: root });

        yield* moveMessages([child], target);

        expect(yield* message(child)).toMatchObject({
          postId: target,
          repliesToId: null,
          replyToMessageId: root,
        });
        expect(yield* message(root)).toMatchObject({ postId: source });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "unfiles a message by removing its event, activity and count",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const source = yield* createConversation("Launch plan");
        const filed = yield* sendMessage(source);
        const before = yield* postCounters(source);
        const activityBefore = yield* db.teamMessageBoardPostCounts.findUniqueOrThrow({
          where: { id: source },
          select: { updatedAt: true },
        });

        yield* moveMessages([filed], null);

        expect(yield* message(filed)).toMatchObject({ postId: null, filing: "corrected" });
        expect(
          yield* db.teamMessageBoardPostEvent.findUnique({ where: { replyId: filed } }),
        ).toBeNull();
        expect(
          yield* db.teamMessageBoardActivity.findUnique({ where: { replyId: filed } }),
        ).toBeNull();
        expect(
          yield* db.circleStreamEntry.findUnique({ where: { messageId: filed } }),
        ).not.toBeNull();
        expect(yield* postCounters(source)).toEqual({
          commentCount: before.commentCount - 1,
          eventCount: before.eventCount - 1,
        });
        expect(
          yield* db.teamMessageBoardPostCounts.findUniqueOrThrow({
            where: { id: source },
            select: { updatedAt: true },
          }),
        ).toStrictEqual(activityBefore);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "keeps a message with a poll in its conversation and moves its poll along with it",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const source = yield* createConversation("Launch plan");
        const target = yield* createConversation("Pricing");
        const pollReply = createId();
        const createdAt = Date.now();

        yield* runMutator(commentClientMutators.create, {
          args: {
            id: pollReply,
            postId: source,
            content: documentNode([
              makePollNode({
                id: createId(),
                question: "Which day?",
                options: [
                  { id: createId(), label: "Friday" },
                  { id: createId(), label: "Monday" },
                ],
                allowMultiple: false,
                closesAt: null,
                published: false,
              }),
            ]),
            createdAt,
            eventId: createUlid(createdAt),
            threadSubscriberId: createId(),
            postSubscriberId: createId(),
          },
          ctx: BRUNO_CTX,
        });

        const unfiled = yield* moveMessages([pollReply], null).pipe(Effect.exit);

        expect(
          Equal.equals(
            unfiled,
            Exit.fail(
              new InvalidArgumentException({
                message: "A message with a poll stays in its conversation",
                argumentName: "messageIds",
              }),
            ),
          ),
        ).toBe(true);
        expect(yield* message(pollReply)).toMatchObject({ postId: source });

        yield* moveMessages([pollReply], target);

        expect(yield* db.poll.findFirstOrThrow({ where: { commentId: pollReply } })).toMatchObject({
          postId: target,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "keeps a reply that was never in the chat in its conversation instead of unfiling it",
    Effect.fn(
      function* () {
        const source = yield* createConversation("Launch plan");
        const root = yield* sendMessage(source);
        const legacy = yield* replyInThread({ postId: source, repliesToId: root });

        const unfiled = yield* moveMessages([legacy], null).pipe(Effect.exit);

        expect(
          Equal.equals(
            unfiled,
            Exit.fail(
              new InvalidArgumentException({
                message: "A reply that was never in the chat stays in its conversation",
                argumentName: "messageIds",
              }),
            ),
          ),
        ).toBe(true);
        expect(yield* message(legacy)).toMatchObject({ postId: source });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

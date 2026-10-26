import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  FABIA_ONLY_MENTION_VISUAL_POST_ID,
  FABIA_TEAM_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import {
  teamHead,
  teamHeadSelect,
  teamMemberReadState,
  teamMemberReadStateSelect,
  updateTeamHead,
  updateTeamMemberReadStateMany,
} from "@reintersect/database/turnState";
import { createUlid } from "@reintersect/database/ulid";
import { type ActivityReasonEntry, activitySubjectKey } from "@reintersect/effect/schema";
import { makeCallQuoteNode, type QuoteSource, quoteNode } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, Exit, Order } from "effect";
import { NoSuchElementException } from "effect/Cause";
import {
  AUSTIN_CTX,
  BRUNO_CTX,
  createAllDbsLayer,
  FABIA_CTX,
  migratedActivityFields,
  runMutator,
} from "#__test__/index";
import { InvalidArgumentException, NotAllowedException } from "#effect/errors";
import { dmClientMutators, movedCommentId, SHARED_CIRCLE_REQUIRED } from "#mutations/index";

const AT = Date.UTC(2026, 9, 11, 9);

const REQUESTED_AT = AT + 60_000;

const DECIDED_AT = AT + 120_000;

const text = (value: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: value }] }],
});

interface SeedDmOptions {
  readonly fromMemberId: string;
  readonly toMemberId: string;
  readonly body: string;
  readonly offset: number;
  readonly replyToMessageId?: string;
}

const seedDm = Effect.fn("test.seedDm")(function* ({
  fromMemberId,
  toMemberId,
  body,
  offset,
  replyToMessageId,
}: SeedDmOptions) {
  const db = yield* PrismaService;

  const message = yield* db.memberChatMessage.create({
    data: {
      fromMemberId,
      toMemberId,
      content: text(body),
      replyToMessageId: replyToMessageId ?? null,
      createdAt: new Date(AT + offset),
    },
  });

  return message.id;
});

const seedThread = Effect.gen(function* () {
  const first = yield* seedDm({
    fromMemberId: BRUNO_MEMBER_ID,
    toMemberId: FABIA_MEMBER_ID,
    body: "Should we move standup?",
    offset: 0,
  });
  const second = yield* seedDm({
    fromMemberId: FABIA_MEMBER_ID,
    toMemberId: BRUNO_MEMBER_ID,
    body: "Thursdays work better",
    offset: 1000,
  });
  const third = yield* seedDm({
    fromMemberId: BRUNO_MEMBER_ID,
    toMemberId: FABIA_MEMBER_ID,
    body: "Thursday it is",
    offset: 2000,
    replyToMessageId: first,
  });

  return { first, second, third };
});

interface RequestOptions {
  readonly messageIds: ReadonlyArray<string>;
  readonly partnerMemberId?: string;
  readonly title?: string;
  readonly teamId?: string;
}

const requestArgs = ({
  messageIds,
  partnerMemberId = FABIA_MEMBER_ID,
  title = "Standup plan",
  teamId = ALL_HANDS_TEAM_ID,
}: RequestOptions) => ({
  id: createId(),
  partnerMemberId,
  teamId,
  messageIds,
  title,
  systemMessageId: createId(),
  conversationId: createId(),
  reverseConversationId: createId(),
  createdAt: REQUESTED_AT,
});

const requestMove = (args: ReturnType<typeof requestArgs>) =>
  runMutator(dmClientMutators.requestMove, { args, ctx: BRUNO_CTX });

const resolveArgs = (id: string, approve: boolean) => ({
  id,
  approve,
  postId: createId(),
  linkMessageId: createId(),
  conversationId: createId(),
  reverseConversationId: createId(),
  decidedAt: DECIDED_AT,
});

const resolveMove = (args: ReturnType<typeof resolveArgs>, ctx = FABIA_CTX) =>
  runMutator(dmClientMutators.resolveMove, { args, ctx });

const leaveAllHands = (memberId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamMember.update({
      where: { teamId_memberId: { teamId: ALL_HANDS_TEAM_ID, memberId } },
      data: { disabled: true },
    }),
  );

const notShared = (argumentName: string) =>
  Exit.fail(new InvalidArgumentException({ message: SHARED_CIRCLE_REQUIRED, argumentName }));

const findRequest = (id: string) =>
  Effect.flatMap(PrismaService, (db) => db.dmMoveRequest.findUnique({ where: { id } }));

const findMessage = (id: string) =>
  Effect.flatMap(PrismaService, (db) => db.memberChatMessage.findUnique({ where: { id } }));

const conversation = (fromMemberId: string, toMemberId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.memberChatConversation.findUniqueOrThrow({
      where: { fromMemberId_toMemberId: { fromMemberId, toMemberId } },
      select: { unreadCount: true, messageCount: true, eventCount: true },
    }),
  );

const seedMoveActivity = Effect.fn("test.seedMoveActivity")(function* (moveRequestId: string) {
  const db = yield* PrismaService;

  const entry: ActivityReasonEntry = {
    reason: "moveRequested",
    tier: "needsYou",
    actorId: BRUNO_MEMBER_ID,
    at: REQUESTED_AT,
    sourceKey: `move-request:${moveRequestId}`,
    target: null,
    verb: "approve",
  };
  const item = yield* db.activityItem.create({
    data: {
      memberId: FABIA_MEMBER_ID,
      subjectKey: activitySubjectKey("moveRequest", moveRequestId),
      subjectKind: "moveRequest",
      subjectId: moveRequestId,
      tier: "needsYou",
      reason: "moveRequested",
      reasonActorId: BRUNO_MEMBER_ID,
      reasonAt: new Date(REQUESTED_AT),
      reasons: [entry],
      sourceKeys: [entry.sourceKey],
      primaryVerb: "approve",
      lastEventAt: new Date(REQUESTED_AT),
      ...migratedActivityFields({
        subject: { kind: "moveRequest", id: moveRequestId },
        reasons: [entry],
      }),
    },
  });

  return item.id;
});

describe("[zero.client] dm.requestMove", () => {
  it.effect(
    "files a pending request in thread order with a system row for the partner",
    Effect.fn(
      function* () {
        const { first, second, third } = yield* seedThread;
        const args = requestArgs({ messageIds: [third, first, second], title: "  Standup plan  " });

        yield* requestMove(args);

        const request = yield* findRequest(args.id);

        expect(request).toMatchObject({
          organizationId: REINTERSECT_ORG_ID,
          requesterMemberId: BRUNO_MEMBER_ID,
          partnerMemberId: FABIA_MEMBER_ID,
          teamId: ALL_HANDS_TEAM_ID,
          messageIds: [first, second, third],
          title: "Standup plan",
          status: "pending",
          decidedAt: null,
          postId: null,
          linkMessageId: null,
        });
        expect(request?.preview).toEqual([
          {
            messageId: first,
            authorMemberId: BRUNO_MEMBER_ID,
            createdAt: AT,
            text: "Should we move standup?",
          },
          {
            messageId: second,
            authorMemberId: FABIA_MEMBER_ID,
            createdAt: AT + 1000,
            text: "Thursdays work better",
          },
          {
            messageId: third,
            authorMemberId: BRUNO_MEMBER_ID,
            createdAt: AT + 2000,
            text: "Thursday it is",
          },
        ]);
        expect(yield* findMessage(args.systemMessageId)).toMatchObject({
          kind: "system",
          fromMemberId: BRUNO_MEMBER_ID,
          toMemberId: FABIA_MEMBER_ID,
          replyToMessageId: null,
          systemData: {
            type: "moveRequest",
            moveRequestId: args.id,
            teamId: ALL_HANDS_TEAM_ID,
            messageCount: 3,
          },
        });
        expect(yield* conversation(BRUNO_MEMBER_ID, FABIA_MEMBER_ID)).toEqual({
          unreadCount: 1,
          messageCount: 1,
          eventCount: 1,
        });
        expect(yield* conversation(FABIA_MEMBER_ID, BRUNO_MEMBER_ID)).toEqual({
          unreadCount: 0,
          messageCount: 1,
          eventCount: 1,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a message from another pair",
    Effect.fn(
      function* () {
        const { first } = yield* seedThread;
        const elsewhere = yield* seedDm({
          fromMemberId: AUSTIN_MEMBER_ID,
          toMemberId: FABIA_MEMBER_ID,
          body: "Not yours",
          offset: 500,
        });
        const args = requestArgs({ messageIds: [first, elsewhere] });

        const result = yield* requestMove(args).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new InvalidArgumentException({
              message: "Pick messages from this conversation",
              argumentName: "messageIds",
            }),
          ),
        );
        expect(yield* findRequest(args.id)).toBeNull();
        expect(yield* findMessage(args.systemMessageId)).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a circle that is not a chat circle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { first } = yield* seedThread;
        const args = requestArgs({ messageIds: [first] });

        yield* db.team.update({ where: { id: ALL_HANDS_TEAM_ID }, data: { kind: "posts" } });

        const result = yield* requestMove(args).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new InvalidArgumentException({
              message: "Messages can only move into a chat circle",
              argumentName: "teamId",
            }),
          ),
        );
        expect(yield* findRequest(args.id)).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a circle the partner isn't in",
    Effect.fn(
      function* () {
        const { first } = yield* seedThread;
        const args = requestArgs({ messageIds: [first], teamId: FRENS_TEAM_ID });

        const result = yield* requestMove(args).pipe(Effect.exit);

        expect(result).toStrictEqual(notShared("teamId"));
        expect(yield* findRequest(args.id)).toBeNull();
        expect(yield* findMessage(args.systemMessageId)).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a circle only the partner is in",
    Effect.fn(
      function* () {
        const { first } = yield* seedThread;
        const args = requestArgs({ messageIds: [first], teamId: FABIA_TEAM_ID });

        const result = yield* requestMove(args).pipe(Effect.exit);

        expect(result).toStrictEqual(notShared("teamId"));
        expect(yield* findRequest(args.id)).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a circle the partner was removed from",
    Effect.fn(
      function* () {
        const { first } = yield* seedThread;
        const args = requestArgs({ messageIds: [first] });

        yield* leaveAllHands(FABIA_MEMBER_ID);

        const result = yield* requestMove(args).pipe(Effect.exit);

        expect(result).toStrictEqual(notShared("teamId"));
        expect(yield* findRequest(args.id)).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a move to yourself",
    Effect.fn(
      function* () {
        const { first } = yield* seedThread;
        const args = requestArgs({ messageIds: [first], partnerMemberId: BRUNO_MEMBER_ID });

        const result = yield* requestMove(args).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: "Moving needs another person to approve" })),
        );
        expect(yield* findRequest(args.id)).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] dm.resolveMove", () => {
  it.effect(
    "only lets the partner answer",
    Effect.fn(
      function* () {
        const { first } = yield* seedThread;
        const request = requestArgs({ messageIds: [first] });

        yield* requestMove(request);

        const byRequester = yield* resolveMove(resolveArgs(request.id, true), BRUNO_CTX).pipe(
          Effect.exit,
        );
        const byOutsider = yield* resolveMove(resolveArgs(request.id, true), AUSTIN_CTX).pipe(
          Effect.exit,
        );

        expect(byRequester).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(byOutsider).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect((yield* findRequest(request.id))?.status).toBe("pending");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "declines and settles the partner's move request activity",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { first } = yield* seedThread;
        const request = requestArgs({ messageIds: [first] });
        const resolve = resolveArgs(request.id, false);

        yield* requestMove(request);

        const itemId = yield* seedMoveActivity(request.id);

        yield* resolveMove(resolve);

        expect(yield* findRequest(request.id)).toMatchObject({
          status: "declined",
          decidedAt: new Date(DECIDED_AT),
          postId: null,
          linkMessageId: null,
        });
        expect(yield* findMessage(resolve.linkMessageId)).toBeNull();
        expect(
          yield* db.teamMessageBoardPost.findUnique({ where: { id: resolve.postId } }),
        ).toBeNull();
        expect(yield* db.activityItem.findUniqueOrThrow({ where: { id: itemId } })).toMatchObject({
          state: "seen",
          hasOpenRequest: false,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "refuses a second answer",
    Effect.fn(
      function* () {
        const { first } = yield* seedThread;
        const request = requestArgs({ messageIds: [first] });
        const approval = resolveArgs(request.id, true);

        yield* requestMove(request);
        yield* resolveMove(resolveArgs(request.id, false));

        const result = yield* resolveMove(approval).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new InvalidArgumentException({
              message: "That move was already answered",
              argumentName: "id",
            }),
          ),
        );
        expect((yield* findRequest(request.id))?.status).toBe("declined");
        expect(yield* findMessage(approval.linkMessageId)).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "approves on the server, links back and copies the messages as their authors",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { first, second, third } = yield* seedThread;
        const request = requestArgs({ messageIds: [first, second, third] });
        const resolve = resolveArgs(request.id, true);
        const commentId = (index: number) => movedCommentId(resolve.postId, index);

        yield* requestMove(request);
        yield* resolveMove(resolve);

        expect(yield* findRequest(request.id)).toMatchObject({
          status: "approved",
          decidedAt: new Date(DECIDED_AT),
          postId: resolve.postId,
          linkMessageId: resolve.linkMessageId,
        });
        expect(yield* findMessage(resolve.linkMessageId)).toMatchObject({
          kind: "moveLink",
          fromMemberId: FABIA_MEMBER_ID,
          toMemberId: BRUNO_MEMBER_ID,
          replyToMessageId: null,
          systemData: {
            type: "moveLink",
            moveRequestId: request.id,
            teamId: ALL_HANDS_TEAM_ID,
            postId: resolve.postId,
            messageCount: 3,
          },
        });
        expect(yield* conversation(FABIA_MEMBER_ID, BRUNO_MEMBER_ID)).toEqual({
          unreadCount: 1,
          messageCount: 2,
          eventCount: 2,
        });
        expect(
          yield* db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: resolve.postId } }),
        ).toMatchObject({ teamId: ALL_HANDS_TEAM_ID, authorId: BRUNO_MEMBER_ID, fromChat: true });
        expect(
          yield* db.teamMessageBoardPostComment.findMany({
            where: { postId: resolve.postId },
            orderBy: { createdAt: "asc" },
            select: {
              id: true,
              teamId: true,
              authorId: true,
              replyToMessageId: true,
              content: true,
            },
          }),
        ).toEqual([
          {
            id: commentId(0),
            teamId: ALL_HANDS_TEAM_ID,
            authorId: BRUNO_MEMBER_ID,
            replyToMessageId: null,
            content: text("Should we move standup?"),
          },
          {
            id: commentId(1),
            teamId: ALL_HANDS_TEAM_ID,
            authorId: FABIA_MEMBER_ID,
            replyToMessageId: null,
            content: text("Thursdays work better"),
          },
          {
            id: commentId(2),
            teamId: ALL_HANDS_TEAM_ID,
            authorId: BRUNO_MEMBER_ID,
            replyToMessageId: commentId(0),
            content: text("Thursday it is"),
          },
        ]);
        expect(
          yield* db.circleStreamEntry.findMany({
            where: { messageId: { in: [commentId(0), commentId(1), commentId(2)] } },
            orderBy: { id: "asc" },
            select: { teamId: true, kind: true, messageId: true },
          }),
        ).toEqual(
          Array.makeBy(3, (index) => ({
            teamId: ALL_HANDS_TEAM_ID,
            kind: "message",
            messageId: commentId(index),
          })),
        );
        expect(
          yield* db.memberChatMessage.findMany({
            where: { id: { in: [first, second, third] } },
            orderBy: { createdAt: "asc" },
            select: { id: true, kind: true, fromMemberId: true, toMemberId: true, content: true },
          }),
        ).toEqual([
          {
            id: first,
            kind: "message",
            fromMemberId: BRUNO_MEMBER_ID,
            toMemberId: FABIA_MEMBER_ID,
            content: text("Should we move standup?"),
          },
          {
            id: second,
            kind: "message",
            fromMemberId: FABIA_MEMBER_ID,
            toMemberId: BRUNO_MEMBER_ID,
            content: text("Thursdays work better"),
          },
          {
            id: third,
            kind: "message",
            fromMemberId: BRUNO_MEMBER_ID,
            toMemberId: FABIA_MEMBER_ID,
            content: text("Thursday it is"),
          },
        ]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});

const QUOTED_WORDS = { type: "paragraph", content: [{ type: "text", text: "brown fox" }] };

const OWN_WORDS = { type: "paragraph", content: [{ type: "text", text: "On the record." }] };

const quoting = (source: QuoteSource) =>
  quoteNode({
    source,
    anchor: { exact: "brown fox", prefix: "The quick ", suffix: " jumps", start: 10 },
    content: [QUOTED_WORDS],
  });

const quotingCall = (id: string, postId: string | null) =>
  makeCallQuoteNode({
    source: { kind: "call", id, postId, fromSeq: 4, toSeq: 6, startMs: 872_000, spokenAt: AT },
    turns: [
      { name: "Bruno St John", text: "So we agree, no launch before the audit." },
      { name: "Fabia", text: "Agreed. I'll book the auditor this week." },
    ],
  });

const asPlainQuote = (quote: JSONContent) => ({ type: "blockquote", content: quote.content });

const seedReply = (place: { readonly postId: string } | { readonly teamId: string }) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamMessageBoardPostComment.create({
      data: {
        id: createId(),
        content: text("The quick brown fox jumps"),
        authorId: BRUNO_MEMBER_ID,
        ...place,
      },
    }),
  );

interface SeedVideoOptions {
  readonly uploadLocation: "Post" | "Comment" | "Message";
  readonly locationId: string;
}

const seedVideo = ({ uploadLocation, locationId }: SeedVideoOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.fileUpload.create({
      data: {
        id: createId(),
        fileName: "demo.mp4",
        mimeType: "video/mp4",
        fileSize: 1024,
        memberId: BRUNO_MEMBER_ID,
        bucket: "mux",
        objectUrl: "mux/demo.mp4",
        status: "Uploaded",
        uploadLocation,
        locationId,
      },
    }),
  );

interface SeedCircleCallOptions {
  readonly teamId: string;
  readonly postId: string;
}

const seedCircleCall = ({ teamId, postId }: SeedCircleCallOptions) =>
  Effect.flatMap(PrismaService, (db) => {
    const id = createId();

    return db.call.create({
      data: {
        id,
        organizationId: REINTERSECT_ORG_ID,
        teamId,
        postId,
        createdById: BRUNO_MEMBER_ID,
        status: "ended",
        shareToken: id,
        roomName: `call_${id}`,
      },
    });
  });

const seedPairCall = Effect.fn("test.seedPairCall")(function* () {
  const db = yield* PrismaService;

  const id = createId();
  const [dmMemberAId, dmMemberBId] = Array.sort([BRUNO_MEMBER_ID, FABIA_MEMBER_ID], Order.string);

  return yield* db.call.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      dmMemberAId,
      dmMemberBId,
      createdById: BRUNO_MEMBER_ID,
      status: "ended",
      shareToken: id,
      roomName: `call_${id}`,
    },
  });
});

const moveQuoting = Effect.fn("test.moveQuoting")(function* (quotes: ReadonlyArray<JSONContent>) {
  const db = yield* PrismaService;

  const messageIds = yield* Effect.forEach(quotes, (quote, index) =>
    db.memberChatMessage
      .create({
        data: {
          fromMemberId: BRUNO_MEMBER_ID,
          toMemberId: FABIA_MEMBER_ID,
          content: { type: "doc", content: [quote, OWN_WORDS] },
          createdAt: new Date(AT + index * 1000),
        },
      })
      .pipe(Effect.map(({ id }) => id)),
  );
  const request = requestArgs({ messageIds });
  const resolve = resolveArgs(request.id, true);

  yield* requestMove(request);
  yield* resolveMove(resolve);

  const moved = yield* db.teamMessageBoardPostComment.findMany({
    where: { postId: resolve.postId },
    orderBy: { createdAt: "asc" },
    select: { content: true },
  });
  const left = yield* db.memberChatMessage.findMany({
    where: { id: { in: messageIds } },
    orderBy: { createdAt: "asc" },
    select: { content: true },
  });

  return {
    moved: Array.map(moved, ({ content }) => content),
    left: Array.map(left, ({ content }) => content),
  };
});

describe("[zero.client] dm.resolveMove quotes", () => {
  it.effect(
    "keeps the source of a quote whose source is in the destination circle",
    Effect.fn(
      function* () {
        const reply = yield* seedReply({ postId: ALL_HANDS_DISCUSSION_POST_ID });
        const chatMessage = yield* seedReply({ teamId: ALL_HANDS_TEAM_ID });
        const postVideo = yield* seedVideo({
          uploadLocation: "Post",
          locationId: ALL_HANDS_DISCUSSION_POST_ID,
        });
        const replyVideo = yield* seedVideo({ uploadLocation: "Comment", locationId: reply.id });
        const call = yield* seedCircleCall({
          teamId: ALL_HANDS_TEAM_ID,
          postId: ALL_HANDS_DISCUSSION_POST_ID,
        });
        const quotes = [
          quoting({ kind: "post", id: ALL_HANDS_DISCUSSION_POST_ID }),
          quoting({ kind: "reply", id: reply.id }),
          quoting({ kind: "reply", id: chatMessage.id }),
          quoting({ kind: "video", id: postVideo.id, timeMs: 42_000, label: "Demo" }),
          quoting({ kind: "video", id: replyVideo.id, timeMs: 42_000, label: "Demo" }),
          quotingCall(call.id, ALL_HANDS_DISCUSSION_POST_ID),
        ];

        const { moved } = yield* moveQuoting(quotes);

        expect(moved).toEqual(
          Array.map(quotes, (quote) => ({ type: "doc", content: [quote, OWN_WORDS] })),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "moves a quote whose source is anywhere else as a plain block quote of the same words",
    Effect.fn(
      function* () {
        const reply = yield* seedReply({ postId: FABIA_ONLY_MENTION_VISUAL_POST_ID });
        const chatMessage = yield* seedReply({ teamId: FRENS_TEAM_ID });
        const postVideo = yield* seedVideo({
          uploadLocation: "Post",
          locationId: FABIA_ONLY_MENTION_VISUAL_POST_ID,
        });
        const directVideo = yield* seedVideo({ uploadLocation: "Message", locationId: createId() });
        const circleCall = yield* seedCircleCall({
          teamId: FABIA_TEAM_ID,
          postId: FABIA_ONLY_MENTION_VISUAL_POST_ID,
        });
        const pairCall = yield* seedPairCall();
        const quotes = [
          quoting({ kind: "post", id: FABIA_ONLY_MENTION_VISUAL_POST_ID }),
          quoting({ kind: "reply", id: reply.id }),
          quoting({ kind: "reply", id: chatMessage.id }),
          quoting({ kind: "video", id: postVideo.id, timeMs: 42_000, label: "Demo" }),
          quoting({ kind: "video", id: directVideo.id, timeMs: 42_000, label: "Demo" }),
          quotingCall(circleCall.id, FABIA_ONLY_MENTION_VISUAL_POST_ID),
          quotingCall(pairCall.id, null),
          {
            type: "quote",
            attrs: { source: { kind: "decision", id: createId() }, anchor: null },
            content: [QUOTED_WORDS],
          },
        ];

        const { moved, left } = yield* moveQuoting(quotes);

        expect(moved).toEqual(
          Array.map(quotes, (quote) => ({
            type: "doc",
            content: [asPlainQuote(quote), OWN_WORDS],
          })),
        );
        expect(left).toEqual(
          Array.map(quotes, (quote) => ({ type: "doc", content: [quote, OWN_WORDS] })),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});

describe("[zero.client] dm.resolveMove circle membership", () => {
  it.effect(
    "refuses to approve once the partner has left the circle, and changes nothing",
    Effect.fn(
      function* () {
        const { first } = yield* seedThread;
        const request = requestArgs({ messageIds: [first] });
        const approval = resolveArgs(request.id, true);

        yield* requestMove(request);
        yield* leaveAllHands(FABIA_MEMBER_ID);

        const result = yield* resolveMove(approval).pipe(Effect.exit);

        expect(result).toStrictEqual(notShared("id"));
        expect(yield* findRequest(request.id)).toMatchObject({ status: "pending", postId: null });
        expect(yield* findMessage(approval.linkMessageId)).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "refuses to approve once the requester has left the circle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { first } = yield* seedThread;
        const request = requestArgs({ messageIds: [first] });
        const approval = resolveArgs(request.id, true);

        yield* requestMove(request);
        yield* leaveAllHands(BRUNO_MEMBER_ID);

        const result = yield* resolveMove(approval).pipe(Effect.exit);

        expect(result).toStrictEqual(notShared("id"));
        expect((yield* findRequest(request.id))?.status).toBe("pending");
        expect(yield* db.teamMessageBoardPost.findUnique({ where: { id: approval.postId } })).toBe(
          null,
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "still lets the partner decline after leaving the circle",
    Effect.fn(
      function* () {
        const { first } = yield* seedThread;
        const request = requestArgs({ messageIds: [first] });

        yield* requestMove(request);
        yield* leaveAllHands(FABIA_MEMBER_ID);
        yield* resolveMove(resolveArgs(request.id, false));

        expect((yield* findRequest(request.id))?.status).toBe("declined");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});

describe("[zero.client] dm.resolveMove unread state", () => {
  const membership = (memberId: string) =>
    Effect.flatMap(PrismaService, (db) =>
      db.teamMember.findUniqueOrThrow({
        where: { teamId_memberId: { teamId: ALL_HANDS_TEAM_ID, memberId } },
        select: { id: true, ...teamMemberReadStateSelect },
      }),
    );

  const readThrough = (memberId: string) =>
    Effect.map(membership(memberId), (row) => teamMemberReadState(row).chatReadEntryId);

  const setReadThrough = (memberId: string, chatReadEntryId: string) =>
    Effect.flatMap(membership(memberId), ({ id }) =>
      updateTeamMemberReadStateMany({ teamMemberIds: [id], data: { chatReadEntryId } }),
    );

  it.effect(
    "moves the circle's stream on for everyone and keeps a caught-up mover caught up",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const before = createUlid(AT);
        const earlier = createUlid(AT - 60_000);
        const { first, second, third } = yield* seedThread;
        const request = requestArgs({ messageIds: [first, second, third] });
        const approval = resolveArgs(request.id, true);

        yield* updateTeamHead({ teamId: ALL_HANDS_TEAM_ID, data: { latestStreamEntryId: before } });
        yield* setReadThrough(BRUNO_MEMBER_ID, before);
        yield* setReadThrough(FABIA_MEMBER_ID, earlier);
        yield* setReadThrough(AUSTIN_MEMBER_ID, before);
        yield* requestMove(request);
        yield* resolveMove(approval);

        const entries = yield* db.circleStreamEntry.findMany({
          where: {
            teamId: ALL_HANDS_TEAM_ID,
            messageId: {
              in: [0, 1, 2].map((index) => movedCommentId(approval.postId, index)),
            },
          },
          orderBy: { id: "asc" },
          select: { id: true },
        });
        const latest = entries.at(-1)?.id;
        const team = teamHead(
          yield* db.team.findUniqueOrThrow({
            where: { id: ALL_HANDS_TEAM_ID },
            select: teamHeadSelect,
          }),
        );

        expect(entries).toHaveLength(3);
        expect(latest !== undefined && latest > before).toBe(true);
        expect(team.latestStreamEntryId).toBe(latest);
        expect(yield* readThrough(BRUNO_MEMBER_ID)).toBe(latest);
        expect(yield* readThrough(FABIA_MEMBER_ID)).toBe(earlier);
        expect(yield* readThrough(AUSTIN_MEMBER_ID)).toBe(before);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});

describe("[zero.client] dm.resolveMove message times", () => {
  it.effect(
    "stamps each copy with when it was said and keeps arrival order in the circle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { first, second, third } = yield* seedThread;
        const request = requestArgs({ messageIds: [first, second, third] });
        const approval = resolveArgs(request.id, true);

        yield* requestMove(request);
        yield* resolveMove(approval);

        expect(
          yield* db.teamMessageBoardPostComment.findMany({
            where: { postId: approval.postId },
            orderBy: { createdAt: "asc" },
            select: { id: true, createdAt: true, saidAt: true },
          }),
        ).toEqual([
          {
            id: movedCommentId(approval.postId, 0),
            createdAt: new Date(DECIDED_AT),
            saidAt: new Date(AT),
          },
          {
            id: movedCommentId(approval.postId, 1),
            createdAt: new Date(DECIDED_AT + 1),
            saidAt: new Date(AT + 1000),
          },
          {
            id: movedCommentId(approval.postId, 2),
            createdAt: new Date(DECIDED_AT + 2),
            saidAt: new Date(AT + 2000),
          },
        ]);
        expect((yield* findRequest(request.id))?.preview).toMatchObject([
          { messageId: first, createdAt: AT },
          { messageId: second, createdAt: AT + 1000 },
          { messageId: third, createdAt: AT + 2000 },
        ]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});

describe("[zero.client] dm.dismissAgreed", () => {
  it.effect(
    "clears the agreed line for the pair and refuses someone outside it",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const [memberAId, memberBId] = Array.sort([BRUNO_MEMBER_ID, FABIA_MEMBER_ID], Order.string);
        const state = yield* db.dmPairState.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            memberAId,
            memberBId,
            agreedStatement: "Standup moves to Thursdays",
            agreedAt: new Date(AT),
          },
        });

        yield* runMutator(dmClientMutators.dismissAgreed, {
          args: { partnerMemberId: BRUNO_MEMBER_ID, dismissedAt: AT + 5000 },
          ctx: FABIA_CTX,
        });

        const outsider = yield* runMutator(dmClientMutators.dismissAgreed, {
          args: { partnerMemberId: FABIA_MEMBER_ID, dismissedAt: AT + 6000 },
          ctx: AUSTIN_CTX,
        }).pipe(Effect.exit);

        expect(yield* db.dmPairState.findUniqueOrThrow({ where: { id: state.id } })).toMatchObject({
          agreedStatement: "Standup moves to Thursdays",
          agreedClearedAt: new Date(AT + 5000),
        });
        expect(outsider).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

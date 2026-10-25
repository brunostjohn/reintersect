import type { VoiceMemoSummary } from "@reintersect/voice";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest, NotificationsTest } from "@reintersect/background-jobs/test";
import {
  ALL_HANDS_OWNER_TEAM_MEMBER_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { CircleChatUnavailableError } from "@reintersect/effect/errors";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import {
  documentNode,
  paragraphNode,
  personMentionNode,
  reintersectMentionNode,
  textDocument,
  textNode,
  voiceMemoNode,
} from "@reintersect/tiptap/isomorphic";
import { NotAllowedException } from "@reintersect/zero/effect/errors";
import { followUpId, messageClientMutators, movedCommentId } from "@reintersect/zero/mutations";
import { Array, Cause, Duration, Effect, Equal, Exit, Option, Order, Schema } from "effect";
import { vi } from "vitest";
import {
  BRUNO_CTX,
  createFileUpload,
  createServerTestLayer,
  FABIA_CTX,
  MockConfigProvider,
  runMutator,
  validParagraphContent,
} from "#__test__/index";
import { runInServerTransaction } from "#__test__/serverTransaction";
import { circleChatServerMutators } from "#mutations/server/circleChat";
import {
  dmServerMutators,
  followUpServerMutators,
  promiseServerMutators,
} from "#mutations/server/dmExtras";

const flag = vi.hoisted(() => ({ enabled: true }));

vi.mock("#circleChat/flag", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#circleChat/flag")>();
  const effect = await import("effect");

  return { ...actual, circleChatEnabled: () => effect.Effect.succeed(flag.enabled) };
});

const NOT_ON = Exit.fail(
  new NotAllowedException({ message: "This isn't on for this workspace yet" }),
);

const ASK = "Can we ship on Friday?";
const ANSWER = "Friday works for me";
const MOVE_TITLE = "Friday launch";

const MENTIONING_ASK = documentNode([
  paragraphNode([
    personMentionNode(FABIA_MEMBER_ID, "Fabia"),
    textNode(" can we ship on Friday? "),
    reintersectMentionNode(),
  ]),
]);

const NAMING_AUSTIN = documentNode([
  paragraphNode([textNode("Worth asking "), personMentionNode(AUSTIN_MEMBER_ID, "Austin Powers")]),
]);

const capturedEvents = Effect.fn("test.capturedEvents")(function* (event: string) {
  const posthog = yield* PosthogTest;

  const events = yield* posthog.getCapturedEvents;

  return events.filter((captured) => captured.event === event);
});

const jobsNamed = Effect.fn("test.jobsNamed")(function* (jobId: string) {
  const bgJobs = yield* BackgroundJobsTest;

  const jobs = yield* bgJobs.getScheduledJobs;

  return jobs.filter((job) => job.jobId === jobId);
});

const unavailableReason = (exit: Exit.Exit<unknown, unknown>) =>
  Exit.match(exit, {
    onSuccess: () => Option.none(),
    onFailure: (cause) =>
      Cause.failureOption(cause).pipe(
        Option.filter(Schema.is(CircleChatUnavailableError)),
        Option.filter(({ teamId }) => teamId === ALL_HANDS_TEAM_ID),
        Option.map(({ reason }) => reason),
      ),
  }).pipe(Option.getOrNull);

const createPromise = Effect.fn("test.createPromise")(function* () {
  const db = yield* PrismaService;

  return yield* db.memberPromise.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      ownerMemberId: BRUNO_MEMBER_ID,
      text: "Send the launch notes by Friday",
      source: "dm",
      sourceKey: createId(),
      confidence: 0.9,
      extractorVersion: "test",
      counterparts: { create: { memberId: FABIA_MEMBER_ID } },
    },
  });
});

const promiseEvents = (promiseId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.memberPromiseEvent.findMany({ where: { promiseId }, orderBy: { createdAt: "asc" } }),
  );

interface SendDmOptions {
  readonly ctx: typeof BRUNO_CTX;
  readonly toMemberId: string;
  readonly text: string;
  readonly content?: ReturnType<typeof textDocument>;
}

const sendDm = Effect.fn("test.sendDm")(function* ({
  ctx,
  toMemberId,
  text,
  content = textDocument(text),
}: SendDmOptions) {
  const id = createId();

  yield* runMutator(messageClientMutators.create, {
    args: {
      id,
      content,
      toMemberId,
      createdAt: Date.now(),
      conversationId: createId(),
      reverseConversationId: createId(),
    },
    ctx,
  });

  return id;
});

const requestMoveArgs = (teamId: string, messageIds: ReadonlyArray<string>) => ({
  id: createId(),
  partnerMemberId: FABIA_MEMBER_ID,
  teamId,
  messageIds: [...messageIds],
  title: MOVE_TITLE,
  systemMessageId: createId(),
  conversationId: createId(),
  reverseConversationId: createId(),
  createdAt: Date.now(),
});

const requestMove = Effect.fn("test.requestMove")(function* () {
  const messageIds = [
    yield* sendDm({ ctx: BRUNO_CTX, toMemberId: FABIA_MEMBER_ID, text: ASK }),
    yield* sendDm({ ctx: FABIA_CTX, toMemberId: BRUNO_MEMBER_ID, text: ANSWER }),
  ];
  const args = requestMoveArgs(ALL_HANDS_TEAM_ID, messageIds);

  yield* runMutator(dmServerMutators.requestMove, { args, ctx: BRUNO_CTX });

  return { args, messageIds };
});

const resolveArgs = (id: string, approve: boolean) => ({
  id,
  approve,
  postId: createId(),
  linkMessageId: createId(),
  conversationId: createId(),
  reverseConversationId: createId(),
  decidedAt: Date.now(),
});

describe("[zero.server] promise.markDone", () => {
  beforeEach(() => {
    flag.enabled = true;
  });

  it.effect(
    "captures promise_done when the promise closes and not again once it is done",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const promise = yield* createPromise();

        yield* runMutator(promiseServerMutators.markDone, {
          args: { id: promise.id, via: "button" },
          ctx: BRUNO_CTX,
        });
        yield* runMutator(promiseServerMutators.markDone, {
          args: { id: promise.id, via: "activity" },
          ctx: FABIA_CTX,
        });

        expect(
          yield* db.memberPromise.findUniqueOrThrow({ where: { id: promise.id } }),
        ).toMatchObject({ status: "done", statusChangedById: BRUNO_MEMBER_ID });
        expect(yield* promiseEvents(promise.id)).toMatchObject([
          {
            kind: "done",
            actorId: BRUNO_MEMBER_ID,
            byReintersect: false,
            via: "button",
            fromStatus: "open",
            toStatus: "done",
            organizationId: REINTERSECT_ORG_ID,
            source: "dm",
            ownerMemberId: BRUNO_MEMBER_ID,
            counterpartMemberIds: [FABIA_MEMBER_ID],
          },
        ]);
        expect(yield* capturedEvents("promise_done")).toEqual([
          expect.objectContaining({
            properties: expect.objectContaining({
              promise_id: promise.id,
              source: "dm",
              via: "button",
            }),
          }),
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "still closes the promise when the capture fails",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        yield* posthog.failCaptures;

        const promise = yield* createPromise();
        const result = yield* runMutator(promiseServerMutators.markDone, {
          args: { id: promise.id, via: "button" },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(Equal.equals(result, Exit.void)).toBe(true);
        expect(
          yield* db.memberPromise.findUniqueOrThrow({ where: { id: promise.id } }),
        ).toMatchObject({ status: "done" });
        expect(
          (yield* posthog.getCaptureAttempts).filter(({ event }) => event === "promise_done"),
        ).toHaveLength(1);
        expect(yield* capturedEvents("promise_done")).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses to drop a promise for anyone but its owner",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const promise = yield* createPromise();
        const result = yield* runMutator(promiseServerMutators.drop, {
          args: { id: promise.id },
          ctx: FABIA_CTX,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new NotAllowedException({ message: "Only the person who made a promise can drop it" }),
          ),
        );
        expect(
          yield* db.memberPromise.findUniqueOrThrow({ where: { id: promise.id } }),
        ).toMatchObject({ status: "open" });
        expect(yield* promiseEvents(promise.id)).toStrictEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] promise.reopen", () => {
  beforeEach(() => {
    flag.enabled = true;
  });

  it.effect(
    "reopens what Reintersect closed, marks the re-read undone and captures promise_reopened once",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const promise = yield* createPromise();
        const closedAt = new Date("2026-10-12T09:00:00.000Z");

        yield* db.memberPromise.update({
          where: { id: promise.id },
          data: { status: "done", statusChangedAt: closedAt, statusChangedById: "reintersect" },
        });
        yield* db.memberPromiseCheck.create({
          data: {
            promiseId: promise.id,
            checkKey: "idle:2026-10-12",
            verdict: "done",
            readThroughAt: closedAt,
            messageCount: 3,
            extractorVersion: "test",
            checkedAt: closedAt,
          },
        });

        yield* runMutator(promiseServerMutators.reopen, {
          args: { id: promise.id },
          ctx: FABIA_CTX,
        });
        yield* runMutator(promiseServerMutators.reopen, {
          args: { id: promise.id },
          ctx: BRUNO_CTX,
        });

        expect(
          yield* db.memberPromise.findUniqueOrThrow({ where: { id: promise.id } }),
        ).toMatchObject({ status: "open", statusChangedAt: null, statusChangedById: null });

        const check = yield* db.memberPromiseCheck.findUniqueOrThrow({
          where: { promiseId: promise.id },
        });

        expect(check.undoneById).toBe(FABIA_MEMBER_ID);
        expect(check.undoneAt).toBeInstanceOf(Date);
        expect(yield* capturedEvents("promise_reopened")).toEqual([
          expect.objectContaining({
            properties: expect.objectContaining({
              promise_id: promise.id,
              source: "dm",
              closed_by: "reintersect",
            }),
          }),
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "keeps the closing evidence in a reopened event although the promise row forgets it",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const promise = yield* createPromise();

        yield* db.memberPromise.update({
          where: { id: promise.id },
          data: {
            status: "dropped",
            statusChangedAt: new Date("2026-10-12T09:00:00.000Z"),
            statusChangedById: "reintersect",
            closedEvidenceSource: "dm",
            closedEvidenceMessageId: "dm-joke",
            closedKind: "joke",
          },
        });

        yield* runMutator(promiseServerMutators.reopen, {
          args: { id: promise.id },
          ctx: BRUNO_CTX,
        });

        expect(
          yield* db.memberPromise.findUniqueOrThrow({ where: { id: promise.id } }),
        ).toMatchObject({
          status: "open",
          closedEvidenceSource: null,
          closedEvidenceMessageId: null,
          closedKind: null,
        });
        expect(yield* promiseEvents(promise.id)).toMatchObject([
          {
            kind: "reopened",
            actorId: BRUNO_MEMBER_ID,
            fromStatus: "dropped",
            toStatus: "open",
            closedEvidenceSource: "dm",
            closedEvidenceMessageId: "dm-joke",
            closedKind: "joke",
          },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses while circle chat is off and leaves the promise closed",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const promise = yield* createPromise();

        yield* db.memberPromise.update({
          where: { id: promise.id },
          data: { status: "dropped", statusChangedById: "reintersect" },
        });

        flag.enabled = false;

        const result = yield* runMutator(promiseServerMutators.reopen, {
          args: { id: promise.id },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(NOT_ON);
        expect(
          yield* db.memberPromise.findUniqueOrThrow({ where: { id: promise.id } }),
        ).toMatchObject({ status: "dropped", statusChangedById: "reintersect" });
        expect(yield* capturedEvents("promise_reopened")).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] DM extras while circle chat is off", () => {
  beforeEach(() => {
    flag.enabled = true;
  });

  it.effect(
    "refuses every DM extra and leaves the promise open",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const promise = yield* createPromise();
        const messageId = yield* sendDm({ ctx: BRUNO_CTX, toMemberId: FABIA_MEMBER_ID, text: ASK });
        const setAt = Date.now();

        flag.enabled = false;

        const results = yield* Effect.all([
          runMutator(promiseServerMutators.markDone, {
            args: { id: promise.id, via: "button" },
            ctx: BRUNO_CTX,
          }).pipe(Effect.exit),
          runMutator(promiseServerMutators.drop, {
            args: { id: promise.id },
            ctx: BRUNO_CTX,
          }).pipe(Effect.exit),
          runMutator(followUpServerMutators.set, {
            args: {
              messageKind: "dm",
              messageId,
              kind: "remindMe",
              dueAt: setAt + Duration.toMillis(Duration.days(1)),
              setAt,
            },
            ctx: BRUNO_CTX,
          }).pipe(Effect.exit),
          runMutator(followUpServerMutators.cancel, {
            args: { id: followUpId(BRUNO_MEMBER_ID, messageId) },
            ctx: BRUNO_CTX,
          }).pipe(Effect.exit),
          runMutator(dmServerMutators.resolveMove, {
            args: resolveArgs(createId(), true),
            ctx: FABIA_CTX,
          }).pipe(Effect.exit),
          runMutator(dmServerMutators.dismissAgreed, {
            args: { partnerMemberId: FABIA_MEMBER_ID, dismissedAt: setAt },
            ctx: BRUNO_CTX,
          }).pipe(Effect.exit),
        ]);

        expect(results).toStrictEqual(Array.replicate(NOT_ON, 6));
        expect(
          yield* db.memberPromise.findUniqueOrThrow({ where: { id: promise.id } }),
        ).toMatchObject({ status: "open" });
        expect(
          yield* db.followUp.findUnique({ where: { id: followUpId(BRUNO_MEMBER_ID, messageId) } }),
        ).toBeNull();
        expect(yield* capturedEvents("promise_done")).toEqual([]);
        expect(yield* capturedEvents("follow_up_set")).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] followUp.set", () => {
  beforeEach(() => {
    flag.enabled = true;
  });

  it.effect(
    "captures a DM follow-up with its kind and a typed time",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const messageId = yield* sendDm({ ctx: BRUNO_CTX, toMemberId: FABIA_MEMBER_ID, text: ASK });
        const setAt = Date.now();
        const id = followUpId(BRUNO_MEMBER_ID, messageId);

        yield* runMutator(followUpServerMutators.set, {
          args: {
            messageKind: "dm",
            messageId,
            kind: "noReplyBy",
            dueAt: setAt + Duration.toMillis(Duration.days(1)),
            setAt,
            source: "typed",
          },
          ctx: BRUNO_CTX,
        });

        expect(yield* db.followUp.findUniqueOrThrow({ where: { id } })).toMatchObject({
          memberId: BRUNO_MEMBER_ID,
          kind: "noReplyBy",
          dmMessageId: messageId,
          partnerMemberId: FABIA_MEMBER_ID,
          status: "pending",
        });
        expect(yield* capturedEvents("follow_up_set")).toEqual([
          expect.objectContaining({
            properties: expect.objectContaining({
              follow_up_id: id,
              kind: "noReplyBy",
              message_kind: "dm",
              source: "typed",
            }),
          }),
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "captures a circle chat follow-up as circle_chat",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const messageId = createId();
        const setAt = Date.now();
        const id = followUpId(BRUNO_MEMBER_ID, messageId);

        yield* runMutator(circleChatServerMutators.send, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            id: messageId,
            eventId: createUlid(setAt),
            createdAt: setAt,
            content: validParagraphContent,
          },
          ctx: BRUNO_CTX,
        });
        yield* runMutator(followUpServerMutators.set, {
          args: {
            messageKind: "circleChat",
            messageId,
            kind: "remindMe",
            dueAt: setAt + Duration.toMillis(Duration.hours(3)),
            setAt,
            source: "preset",
          },
          ctx: BRUNO_CTX,
        });

        expect(yield* db.followUp.findUniqueOrThrow({ where: { id } })).toMatchObject({
          kind: "remindMe",
          chatMessageId: messageId,
          teamId: ALL_HANDS_TEAM_ID,
          partnerMemberId: null,
        });
        expect(yield* capturedEvents("follow_up_set")).toEqual([
          expect.objectContaining({
            properties: expect.objectContaining({
              follow_up_id: id,
              kind: "remindMe",
              message_kind: "circle_chat",
              source: "preset",
            }),
          }),
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] dm.requestMove", () => {
  beforeEach(() => {
    flag.enabled = true;
  });

  it.effect(
    "records the request, notifies the partner and captures the message count",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const notifications = yield* NotificationsTest;

        const { args, messageIds } = yield* requestMove();

        expect(yield* db.dmMoveRequest.findUniqueOrThrow({ where: { id: args.id } })).toMatchObject(
          {
            requesterMemberId: BRUNO_MEMBER_ID,
            partnerMemberId: FABIA_MEMBER_ID,
            teamId: ALL_HANDS_TEAM_ID,
            messageIds,
            title: MOVE_TITLE,
            status: "pending",
          },
        );
        expect(
          yield* db.memberChatMessage.findUniqueOrThrow({ where: { id: args.systemMessageId } }),
        ).toMatchObject({
          kind: "system",
          fromMemberId: BRUNO_MEMBER_ID,
          toMemberId: FABIA_MEMBER_ID,
          systemData: {
            type: "moveRequest",
            moveRequestId: args.id,
            teamId: ALL_HANDS_TEAM_ID,
            messageCount: 2,
          },
        });
        expect(
          (yield* notifications.getScheduledNotifications).filter(
            ({ id }) => id === "move-requested",
          ),
        ).toEqual([
          expect.objectContaining({
            payload: { moveRequestId: args.id },
            idempotencyKey: args.id,
            actorId: BRUNO_MEMBER_ID,
            options: expect.objectContaining({ attempts: 3 }),
          }),
        ]);
        expect(yield* capturedEvents("dm_move_requested")).toEqual([
          expect.objectContaining({
            properties: expect.objectContaining({ move_request_id: args.id, message_count: 2 }),
          }),
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses a posts-only circle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const messageId = yield* sendDm({ ctx: BRUNO_CTX, toMemberId: FABIA_MEMBER_ID, text: ASK });

        yield* db.team.update({ where: { id: ALL_HANDS_TEAM_ID }, data: { kind: "posts" } });

        const args = requestMoveArgs(ALL_HANDS_TEAM_ID, [messageId]);
        const result = yield* runMutator(dmServerMutators.requestMove, {
          args,
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(unavailableReason(result)).toBe("posts");
        expect(yield* db.dmMoveRequest.findUnique({ where: { id: args.id } })).toBeNull();
        expect(yield* capturedEvents("dm_move_requested")).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses a circle the requester isn't in",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const notifications = yield* NotificationsTest;

        const messageId = yield* sendDm({ ctx: BRUNO_CTX, toMemberId: FABIA_MEMBER_ID, text: ASK });
        const args = requestMoveArgs(AUSTIN_TEAM_ID, [messageId]);
        const result = yield* runMutator(dmServerMutators.requestMove, {
          args,
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(Exit.isFailure(result)).toBe(true);
        expect(yield* db.dmMoveRequest.findUnique({ where: { id: args.id } })).toBeNull();
        expect(
          yield* db.memberChatMessage.findUnique({ where: { id: args.systemMessageId } }),
        ).toBeNull();
        expect(yield* notifications.getScheduledNotifications).toEqual([]);
        expect(yield* capturedEvents("dm_move_requested")).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses while circle chat is off for the workspace",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const messageId = yield* sendDm({ ctx: BRUNO_CTX, toMemberId: FABIA_MEMBER_ID, text: ASK });

        flag.enabled = false;

        const args = requestMoveArgs(ALL_HANDS_TEAM_ID, [messageId]);
        const result = yield* runMutator(dmServerMutators.requestMove, {
          args,
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(unavailableReason(result)).toBe("disabled");
        expect(yield* db.dmMoveRequest.findUnique({ where: { id: args.id } })).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] dm.resolveMove", () => {
  beforeEach(() => {
    flag.enabled = true;
  });

  it.effect(
    "moves the messages into a new circle conversation under their original authors",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const bgJobs = yield* BackgroundJobsTest;

        const { args: request } = yield* requestMove();
        const args = resolveArgs(request.id, true);

        yield* runMutator(dmServerMutators.resolveMove, { args, ctx: FABIA_CTX });

        const commentIds = [movedCommentId(args.postId, 0), movedCommentId(args.postId, 1)];
        const comments = yield* db.teamMessageBoardPostComment.findMany({
          where: { postId: args.postId },
          orderBy: { createdAt: "asc" },
          select: { id: true, authorId: true, content: true },
        });
        const entries = yield* db.circleStreamEntry.findMany({
          where: { messageId: { in: commentIds } },
        });
        const jobs = yield* bgJobs.getScheduledJobs;

        expect(
          yield* db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: args.postId } }),
        ).toMatchObject({ teamId: ALL_HANDS_TEAM_ID, authorId: BRUNO_MEMBER_ID, fromChat: true });
        expect(
          yield* db.conversationCard.findUniqueOrThrow({ where: { id: args.postId } }),
        ).toMatchObject({
          teamId: ALL_HANDS_TEAM_ID,
          titleText: MOVE_TITLE,
          titleSource: "person",
        });
        expect(comments).toEqual([
          { id: commentIds[0], authorId: BRUNO_MEMBER_ID, content: textDocument(ASK) },
          { id: commentIds[1], authorId: FABIA_MEMBER_ID, content: textDocument(ANSWER) },
        ]);
        expect(entries).toHaveLength(2);
        expect(entries).toEqual(
          expect.arrayContaining(
            commentIds.map((messageId) =>
              expect.objectContaining({ messageId, kind: "message", teamId: ALL_HANDS_TEAM_ID }),
            ),
          ),
        );
        expect(
          yield* db.memberChatMessage.findUniqueOrThrow({ where: { id: args.linkMessageId } }),
        ).toMatchObject({
          kind: "moveLink",
          fromMemberId: FABIA_MEMBER_ID,
          toMemberId: BRUNO_MEMBER_ID,
          systemData: {
            type: "moveLink",
            moveRequestId: request.id,
            teamId: ALL_HANDS_TEAM_ID,
            postId: args.postId,
            messageCount: 2,
          },
        });
        expect(
          yield* db.dmMoveRequest.findUniqueOrThrow({ where: { id: request.id } }),
        ).toMatchObject({
          status: "approved",
          postId: args.postId,
          linkMessageId: args.linkMessageId,
        });
        expect(yield* capturedEvents("dm_move_resolved")).toEqual([
          expect.objectContaining({
            properties: expect.objectContaining({
              move_request_id: request.id,
              approved: true,
              message_count: 2,
            }),
          }),
        ]);
        expect(jobs).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              jobId: "sync-post-to-meilisearch",
              payload: { postId: args.postId },
            }),
            ...commentIds.map((commentId) =>
              expect.objectContaining({
                jobId: "sync-comment-to-meilisearch",
                payload: { commentId },
              }),
            ),
          ]),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "keeps the time each message was said and tells the circle once, with nothing per copy",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const notifications = yield* NotificationsTest;

        const messageIds = [
          yield* sendDm({
            ctx: BRUNO_CTX,
            toMemberId: FABIA_MEMBER_ID,
            text: ASK,
            content: MENTIONING_ASK,
          }),
          yield* sendDm({ ctx: FABIA_CTX, toMemberId: BRUNO_MEMBER_ID, text: ANSWER }),
        ];
        const request = requestMoveArgs(ALL_HANDS_TEAM_ID, messageIds);
        const args = resolveArgs(request.id, true);

        yield* runMutator(dmServerMutators.requestMove, { args: request, ctx: BRUNO_CTX });
        yield* runMutator(dmServerMutators.resolveMove, { args, ctx: FABIA_CTX });

        const said = yield* db.memberChatMessage.findMany({
          where: { id: { in: messageIds } },
          select: { createdAt: true },
        });
        const copies = yield* db.teamMessageBoardPostComment.findMany({
          where: { postId: args.postId },
          select: { createdAt: true, saidAt: true },
        });
        const saidTimes = Array.sort(
          Array.map(said, ({ createdAt }) => createdAt.getTime()),
          Order.number,
        );
        const copiedTimes = Array.sort(
          Array.filterMap(copies, ({ saidAt }) =>
            Option.map(Option.fromNullable(saidAt), (at) => at.getTime()),
          ),
          Order.number,
        );

        expect(copies).toHaveLength(2);
        expect(copiedTimes).toEqual(saidTimes);
        expect(
          Array.every(copies, ({ createdAt, saidAt }) =>
            Option.exists(Option.fromNullable(saidAt), (at) => at.getTime() <= createdAt.getTime()),
          ),
        ).toBe(true);
        expect(yield* jobsNamed("create-comment-notifications")).toEqual([]);
        expect(yield* jobsNamed("circle-chat-agent-mention")).toEqual([]);
        expect(
          Array.filter(
            yield* notifications.getScheduledNotifications,
            ({ id }) => id !== "move-requested",
          ),
        ).toEqual([
          expect.objectContaining({
            id: "conversation-moved-from-dm",
            payload: { moveRequestId: request.id, mentionedMemberIds: [] },
            idempotencyKey: request.id,
            actorId: BRUNO_MEMBER_ID,
          }),
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "sends a person the moved messages name one mention, at the first message that names them",
    Effect.fn(
      function* () {
        const notifications = yield* NotificationsTest;

        const messageIds = [
          yield* sendDm({ ctx: BRUNO_CTX, toMemberId: FABIA_MEMBER_ID, text: ASK }),
          yield* sendDm({
            ctx: FABIA_CTX,
            toMemberId: BRUNO_MEMBER_ID,
            text: ANSWER,
            content: NAMING_AUSTIN,
          }),
          yield* sendDm({
            ctx: BRUNO_CTX,
            toMemberId: FABIA_MEMBER_ID,
            text: ASK,
            content: NAMING_AUSTIN,
          }),
        ];
        const request = requestMoveArgs(ALL_HANDS_TEAM_ID, messageIds);
        const args = resolveArgs(request.id, true);
        const firstNamingCopy = movedCommentId(args.postId, 1);

        yield* runMutator(dmServerMutators.requestMove, { args: request, ctx: BRUNO_CTX });
        yield* runMutator(dmServerMutators.resolveMove, { args, ctx: FABIA_CTX });

        const scheduled = Array.filter(
          yield* notifications.getScheduledNotifications,
          ({ id }) => id !== "move-requested",
        );

        expect(scheduled).toHaveLength(2);
        expect(scheduled).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              id: "person-mentioned-in-comment",
              payload: { commentId: firstNamingCopy, mentionedMemberId: AUSTIN_MEMBER_ID },
              idempotencyKey: `comment-${firstNamingCopy}-${AUSTIN_MEMBER_ID}`,
              actorId: FABIA_MEMBER_ID,
            }),
            expect.objectContaining({
              id: "conversation-moved-from-dm",
              payload: { moveRequestId: request.id, mentionedMemberIds: [AUSTIN_MEMBER_ID] },
              idempotencyKey: request.id,
              actorId: BRUNO_MEMBER_ID,
            }),
          ]),
        );
        expect(yield* jobsNamed("create-comment-notifications")).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "declines without touching the circle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { args: request } = yield* requestMove();
        const args = resolveArgs(request.id, false);

        yield* runMutator(dmServerMutators.resolveMove, { args, ctx: FABIA_CTX });

        expect(
          yield* db.dmMoveRequest.findUniqueOrThrow({ where: { id: request.id } }),
        ).toMatchObject({ status: "declined", postId: null, linkMessageId: null });
        expect(
          yield* db.teamMessageBoardPost.findUnique({ where: { id: args.postId } }),
        ).toBeNull();
        expect(
          yield* db.teamMessageBoardPostComment.findMany({ where: { postId: args.postId } }),
        ).toEqual([]);
        expect(
          yield* db.memberChatMessage.findUnique({ where: { id: args.linkMessageId } }),
        ).toBeNull();
        expect(yield* capturedEvents("dm_move_resolved")).toEqual([
          expect.objectContaining({
            properties: expect.objectContaining({ move_request_id: request.id, approved: false }),
          }),
        ]);
        expect(yield* jobsNamed("sync-post-to-meilisearch")).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "writes nothing once the requester has lost write access to the circle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { args: request } = yield* requestMove();
        const args = resolveArgs(request.id, true);

        yield* db.teamMember.update({
          where: { id: ALL_HANDS_OWNER_TEAM_MEMBER_ID },
          data: { disabled: true },
        });

        const result = yield* runMutator(dmServerMutators.resolveMove, {
          args,
          ctx: FABIA_CTX,
        }).pipe(Effect.exit);

        expect(Exit.isFailure(result)).toBe(true);
        expect(
          yield* db.dmMoveRequest.findUniqueOrThrow({ where: { id: request.id } }),
        ).toMatchObject({ status: "pending", postId: null, linkMessageId: null });
        expect(
          yield* db.teamMessageBoardPost.findUnique({ where: { id: args.postId } }),
        ).toBeNull();
        expect(
          yield* db.memberChatMessage.findUnique({ where: { id: args.linkMessageId } }),
        ).toBeNull();
        expect(yield* capturedEvents("dm_move_resolved")).toEqual([]);
        expect(yield* jobsNamed("sync-post-to-meilisearch")).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

const MEMO_SUMMARY: VoiceMemoSummary = {
  version: 1,
  headline: "Ship on Friday",
  gist: "Friday works if QA signs off.",
  topics: [],
  items: [],
};

const sendVoiceMemoDm = Effect.fn("test.sendVoiceMemoDm")(function* () {
  const db = yield* PrismaService;

  const messageId = yield* sendDm({ ctx: BRUNO_CTX, toMemberId: FABIA_MEMBER_ID, text: ASK });
  const upload = yield* createFileUpload({
    fileName: "memo.webm",
    mimeType: "audio/webm",
    uploadLocation: "Message",
    locationId: messageId,
    memberChatMessageId: messageId,
  });
  const attrs = {
    id: upload.id,
    durationMs: 12_000,
    peaks: [0.4, 0.9],
    mimeType: "audio/webm",
    size: 1024,
  };

  yield* db.memberChatMessage.update({
    where: { id: messageId },
    data: { content: documentNode([paragraphNode([textNode(ASK)]), voiceMemoNode(attrs)]) },
  });

  const memo = yield* db.voiceMemo.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      fileUploadId: upload.id,
      memberChatMessageId: messageId,
      senderMemberId: BRUNO_MEMBER_ID,
      durationMs: 12_000,
      status: "ready",
      transcriptRevision: 1,
      summary: MEMO_SUMMARY,
      speakers: { create: { index: 0, resolution: "auto", speechMs: 9000 } },
    },
    select: { id: true, speakers: { select: { id: true } } },
  });

  yield* db.voiceMemoSegment.create({
    data: {
      memoId: memo.id,
      seq: 0,
      speakerId: memo.speakers[0]?.id ?? "",
      startMs: 0,
      endMs: 4000,
      text: "Friday works if QA signs off",
      wordCount: 6,
    },
  });

  return { messageId, uploadId: upload.id, memoId: memo.id };
});

describe("[zero.server] dm.resolveMove voice memos", () => {
  beforeEach(() => {
    flag.enabled = true;
  });

  it.effect(
    "clones a moved message's voice memo onto the circle copy so it reads the same",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const voice = yield* sendVoiceMemoDm();
        const request = requestMoveArgs(ALL_HANDS_TEAM_ID, [voice.messageId]);

        yield* runMutator(dmServerMutators.requestMove, { args: request, ctx: BRUNO_CTX });

        const args = resolveArgs(request.id, true);

        yield* runInServerTransaction(
          dmServerMutators.resolveMove.effect({ args, ctx: FABIA_CTX }),
        );

        const copy = yield* db.fileUpload.findFirstOrThrow({
          where: { copiedFromId: voice.uploadId, uploadLocation: "Comment" },
        });
        const clone = yield* db.voiceMemo.findUniqueOrThrow({
          where: { fileUploadId: copy.id },
          include: { speakers: true, segments: true },
        });

        expect(clone).toMatchObject({
          commentId: movedCommentId(args.postId, 0),
          teamId: ALL_HANDS_TEAM_ID,
          memberChatMessageId: null,
          senderMemberId: BRUNO_MEMBER_ID,
          status: "ready",
          transcriptRevision: 1,
          summary: MEMO_SUMMARY,
        });
        expect(clone.id).not.toBe(voice.memoId);
        expect(clone.speakers).toEqual([
          expect.objectContaining({ index: 0, resolution: "auto", speechMs: 9000 }),
        ]);
        expect(clone.segments).toEqual([
          expect.objectContaining({
            seq: 0,
            speakerId: clone.speakers[0]?.id,
            text: "Friday works if QA signs off",
          }),
        ]);
        expect(yield* db.voiceMemo.findUnique({ where: { id: voice.memoId } })).not.toBeNull();
        expect(yield* jobsNamed("transcribe-voice-memo")).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "transcribes a clone whose memo hadn't finished",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const voice = yield* sendVoiceMemoDm();

        yield* db.voiceMemo.update({
          where: { id: voice.memoId },
          data: { status: "transcribing" },
        });

        const request = requestMoveArgs(ALL_HANDS_TEAM_ID, [voice.messageId]);

        yield* runMutator(dmServerMutators.requestMove, { args: request, ctx: BRUNO_CTX });
        yield* runInServerTransaction(
          dmServerMutators.resolveMove.effect({
            args: resolveArgs(request.id, true),
            ctx: FABIA_CTX,
          }),
        );

        const copy = yield* db.fileUpload.findFirstOrThrow({
          where: { copiedFromId: voice.uploadId, uploadLocation: "Comment" },
        });
        const clone = yield* db.voiceMemo.findUniqueOrThrow({ where: { fileUploadId: copy.id } });

        expect(clone.status).toBe("pending");
        expect(yield* jobsNamed("transcribe-voice-memo")).toEqual([
          expect.objectContaining({
            payload: { memoId: clone.id },
            idempotencyKey: `voice-memo:${clone.id}:0`,
          }),
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] dm.dismissAgreed", () => {
  beforeEach(() => {
    flag.enabled = true;
  });

  it.effect(
    "keeps a person snapshot of the pair state with the Agreed it cleared",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const agreedAt = new Date("2026-10-12T09:00:00.000Z");
        const dismissedAt = Date.parse("2026-10-12T09:30:00.000Z");

        yield* db.dmPairState.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            memberAId: BRUNO_MEMBER_ID,
            memberBId: FABIA_MEMBER_ID,
            agreedMessageId: "dm-proposal",
            agreedStatement: "Ship the pricing page on Tuesday",
            agreedEvidenceMessageIds: ["dm-proposal", "dm-accept"],
            agreedAt,
            revision: 4,
          },
        });

        yield* runMutator(dmServerMutators.dismissAgreed, {
          args: { partnerMemberId: FABIA_MEMBER_ID, dismissedAt },
          ctx: BRUNO_CTX,
        });

        expect(
          yield* db.dmPairStateRun.findMany({
            where: { memberAId: BRUNO_MEMBER_ID, memberBId: FABIA_MEMBER_ID },
          }),
        ).toMatchObject([
          {
            organizationId: REINTERSECT_ORG_ID,
            revision: 4,
            source: "person",
            actorMemberId: BRUNO_MEMBER_ID,
            agreedMessageId: "dm-proposal",
            agreedStatement: "Ship the pricing page on Tuesday",
            agreedAt,
            agreedClearedAt: new Date(dismissedAt),
          },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

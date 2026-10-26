import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  FABIA_TEAM_ID,
  PrismaService,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { Effect } from "effect";
import {
  brunoContext,
  createAllDbsLayer,
  fabiaContext,
  grantMemberShare,
  queryJoins,
  queryRelations,
  runZQL,
  seedConversation,
} from "#__test__/index";
import { homeQueries } from "#queries/home";

const STRANGER_CTX = { ...brunoContext, memberId: "not-a-member", userId: "not-a-user" };

const AT = Date.UTC(2031, 0, 11, 2);

const SINCE = AT - 60_000;

const DOC = { type: "doc", content: [{ type: "paragraph" }] };

const actorIdOf = Effect.fn("test.actorIdOf")(function* (memberId: string) {
  const db = yield* PrismaService;

  const actor = yield* db.actor.findFirstOrThrow({ where: { memberId }, select: { id: true } });

  return actor.id;
});

const seedPost = Effect.fn("test.seedPost")(function* (teamId: string) {
  const db = yield* PrismaService;

  const authorId = yield* actorIdOf(FABIA_MEMBER_ID);
  const post = yield* db.teamMessageBoardPost.create({
    data: { title: DOC, content: DOC, teamId, authorId },
    select: { id: true },
  });

  return post.id;
});

interface CommentSeed {
  readonly postId: string;
  readonly teamId: string;
  readonly minutes: number;
  readonly internal?: boolean;
}

const seedComment = Effect.fn("test.seedComment")(function* ({
  postId,
  teamId,
  minutes,
  internal = false,
}: CommentSeed) {
  const db = yield* PrismaService;

  const authorId = yield* actorIdOf(FABIA_MEMBER_ID);
  const comment = yield* db.teamMessageBoardPostComment.create({
    data: {
      postId,
      teamId,
      authorId,
      content: DOC,
      internal,
      createdAt: new Date(AT + minutes * 60_000),
    },
    select: { id: true },
  });

  return comment.id;
});

const seedCircles = Effect.gen(function* () {
  const openPost = yield* seedPost(ALL_HANDS_TEAM_ID);
  const privatePost = yield* seedPost(FABIA_TEAM_ID);

  const open = yield* seedComment({ postId: openPost, teamId: ALL_HANDS_TEAM_ID, minutes: 1 });
  const internal = yield* seedComment({
    postId: openPost,
    teamId: ALL_HANDS_TEAM_ID,
    minutes: 2,
    internal: true,
  });
  const hidden = yield* seedComment({ postId: privatePost, teamId: FABIA_TEAM_ID, minutes: 3 });

  return { openPost, privatePost, open, internal, hidden };
});

const messageIdsFor = (ctx: typeof brunoContext, messageIds: ReadonlyArray<string>) =>
  runZQL(homeQueries.briefMessages.fn({ args: { messageIds: [...messageIds] }, ctx })).pipe(
    Effect.map((rows) => rows.map(({ id }) => id)),
  );

const withDbs = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(Effect.provide(createAllDbsLayer({ seed: true })));

describe("home.briefMessages", () => {
  it.effect(
    "returns only the messages in circles the caller can read, never internal ones",
    () =>
      withDbs(
        Effect.gen(function* () {
          const { open, internal, hidden } = yield* seedCircles;
          const asked = [hidden, internal, open];

          expect(yield* messageIdsFor(brunoContext, asked)).toStrictEqual([open]);
          expect(yield* messageIdsFor(fabiaContext, asked)).toStrictEqual([open, hidden]);
          expect(yield* messageIdsFor(STRANGER_CTX, asked)).toStrictEqual([]);
        }),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "carries the author's identity for the face",
    () =>
      withDbs(
        Effect.gen(function* () {
          const { open } = yield* seedCircles;

          const [row] = yield* runZQL(
            homeQueries.briefMessages.fn({ args: { messageIds: [open] }, ctx: brunoContext }),
          );

          expect(row?.author?.member?.id).toBe(FABIA_MEMBER_ID);
        }),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "carries the circle and the chat stream entry a permalink needs",
    () =>
      withDbs(
        Effect.gen(function* () {
          const { open } = yield* seedCircles;

          const [row] = yield* runZQL(
            homeQueries.briefMessages.fn({ args: { messageIds: [open] }, ctx: brunoContext }),
          );

          expect(row?.team?.id).toBe(ALL_HANDS_TEAM_ID);
          expect(row?.streamEntry ?? null).toBeNull();
        }),
      ),
    { timeout: 60_000 },
  );
});

interface ChatMessagesSeed {
  readonly memberId: string;
  readonly startsAt: number;
}

const seedChatMessages = Effect.fn("test.seedChatMessages")(function* ({
  memberId,
  startsAt,
}: ChatMessagesSeed) {
  const db = yield* PrismaService;

  const conversationId = yield* seedConversation({ memberId, lastMessageAt: new Date(AT) });
  const prompt = yield* db.memberAgentConversationUserMessage.create({
    data: { conversationId, authorId: memberId, content: DOC },
    select: { id: true },
  });
  const reply = yield* db.memberAgentConversationAssistantMessage.create({
    data: { conversationId, message: { id: createId(), role: "assistant", parts: [] } },
    select: { id: true },
  });
  const promptEventId = createUlid(startsAt + 1000);
  const replyEventId = createUlid(startsAt + 2000);
  const stepEventId = createUlid(startsAt + 3000);

  yield* db.memberAgentConversationEvent.createMany({
    data: [
      { id: promptEventId, conversationId, sortPath: promptEventId, userMessageId: prompt.id },
      { id: replyEventId, conversationId, sortPath: replyEventId, assistantMessageId: reply.id },
      {
        id: stepEventId,
        conversationId,
        parentId: replyEventId,
        sortPath: `${replyEventId}/${stepEventId}`,
      },
    ],
  });

  return { conversationId, promptEventId, replyEventId, stepEventId };
});

const agentEventIdsFor = (ctx: typeof brunoContext, messageIds: ReadonlyArray<string>) =>
  runZQL(homeQueries.briefAgentMessages.fn({ args: { messageIds: [...messageIds] }, ctx })).pipe(
    Effect.map((rows) => rows.map(({ id }) => id)),
  );

describe("home.briefAgentMessages", () => {
  it.effect(
    "returns top-level messages of chats the caller owns or was given",
    () =>
      withDbs(
        Effect.gen(function* () {
          const mine = yield* seedChatMessages({ memberId: BRUNO_MEMBER_ID, startsAt: AT });
          const theirs = yield* seedChatMessages({
            memberId: FABIA_MEMBER_ID,
            startsAt: AT + 60_000,
          });
          const asked = [
            mine.stepEventId,
            mine.replyEventId,
            mine.promptEventId,
            theirs.promptEventId,
            theirs.replyEventId,
          ];

          expect(yield* agentEventIdsFor(brunoContext, asked)).toStrictEqual([
            mine.promptEventId,
            mine.replyEventId,
          ]);
          expect(yield* agentEventIdsFor(fabiaContext, asked)).toStrictEqual([
            theirs.promptEventId,
            theirs.replyEventId,
          ]);
          expect(yield* agentEventIdsFor(STRANGER_CTX, asked)).toStrictEqual([]);

          yield* grantMemberShare({
            conversationId: mine.conversationId,
            memberId: FABIA_MEMBER_ID,
            permission: "read",
          });

          expect(yield* agentEventIdsFor(fabiaContext, asked)).toStrictEqual([
            mine.promptEventId,
            mine.replyEventId,
            theirs.promptEventId,
            theirs.replyEventId,
          ]);
        }),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "relates the chat, the person's message and the agent's reply",
    () =>
      withDbs(
        Effect.gen(function* () {
          const mine = yield* seedChatMessages({ memberId: BRUNO_MEMBER_ID, startsAt: AT });

          const [prompt, reply] = yield* runZQL(
            homeQueries.briefAgentMessages.fn({
              args: { messageIds: [mine.promptEventId, mine.replyEventId] },
              ctx: brunoContext,
            }),
          );

          expect(prompt?.conversation?.conversationType).toBe("reintersect");
          expect(prompt?.userMessage?.author?.id).toBe(BRUNO_MEMBER_ID);
          expect(reply?.assistantMessage?.conversationId).toBe(mine.conversationId);
        }),
      ),
    { timeout: 60_000 },
  );
});

const seedStatusChange = Effect.fn("test.seedStatusChange")(function* (
  postId: string,
  teamId: string,
) {
  const db = yield* PrismaService;

  yield* db.conversationCard.create({ data: { id: postId, teamId, titleText: "Rate limits" } });
  const change = yield* db.conversationStatusChange.create({
    data: {
      teamId,
      postId,
      toPhase: "agreed",
      source: "machine",
      evidenceAt: new Date(AT),
      createdAt: new Date(AT + 10 * 60_000),
    },
    select: { id: true },
  });

  return change.id;
});

describe("home status changes and quiet", () => {
  it.effect(
    "never surfaces a conversation going quiet on Home",
    () =>
      withDbs(
        Effect.gen(function* () {
          const db = yield* PrismaService;

          const agreed = yield* seedStatusChange(
            yield* seedPost(ALL_HANDS_TEAM_ID),
            ALL_HANDS_TEAM_ID,
          );
          const quiet = yield* seedStatusChange(
            yield* seedPost(ALL_HANDS_TEAM_ID),
            ALL_HANDS_TEAM_ID,
          );
          yield* db.conversationStatusChange.update({
            where: { id: quiet },
            data: { fromPhase: "discussing", toPhase: "quiet" },
          });

          const since = yield* runZQL(
            homeQueries.sinceStatusChanges.fn({ args: { since: SINCE }, ctx: brunoContext }),
          );
          const river = yield* runZQL(
            homeQueries.riverStatusChanges.fn({ args: { since: SINCE }, ctx: brunoContext }),
          );

          for (const ids of [since.map(({ id }) => id), river.map(({ id }) => id)]) {
            expect(ids).toContain(agreed);
            expect(ids).not.toContain(quiet);
          }
        }),
      ),
    { timeout: 60_000 },
  );
});

describe("home.sinceStatusChanges", () => {
  it.effect(
    "returns readable changes with the messages said since the visit",
    () =>
      withDbs(
        Effect.gen(function* () {
          const db = yield* PrismaService;

          const { openPost, privatePost, open } = yield* seedCircles;
          const before = yield* seedComment({
            postId: openPost,
            teamId: ALL_HANDS_TEAM_ID,
            minutes: -30,
          });
          const openChange = yield* seedStatusChange(openPost, ALL_HANDS_TEAM_ID);
          yield* seedStatusChange(privatePost, FABIA_TEAM_ID);
          yield* db.conversationStatusChange.updateMany({
            where: { id: openChange },
            data: { actorMemberId: FABIA_MEMBER_ID },
          });

          const rows = yield* runZQL(
            homeQueries.sinceStatusChanges.fn({ args: { since: SINCE }, ctx: brunoContext }),
          );
          const mine = rows.filter(({ postId }) => postId === openPost || postId === privatePost);
          const comments = mine[0]?.card?.post?.comments ?? [];

          expect(mine.map(({ id }) => id)).toStrictEqual([openChange]);
          expect(comments.map(({ id }) => id)).toStrictEqual([open]);
          expect(comments.map(({ id }) => id)).not.toContain(before);
          expect(comments[0]?.author?.memberId).toBe(FABIA_MEMBER_ID);
        }),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves out what the caller changed themselves and conversations merged away since",
    () =>
      withDbs(
        Effect.gen(function* () {
          const db = yield* PrismaService;

          const survivor = yield* seedPost(ALL_HANDS_TEAM_ID);
          const theirs = yield* seedStatusChange(survivor, ALL_HANDS_TEAM_ID);
          const mine = yield* seedStatusChange(
            yield* seedPost(ALL_HANDS_TEAM_ID),
            ALL_HANDS_TEAM_ID,
          );
          const machine = yield* seedStatusChange(
            yield* seedPost(ALL_HANDS_TEAM_ID),
            ALL_HANDS_TEAM_ID,
          );
          const mergedPost = yield* seedPost(ALL_HANDS_TEAM_ID);
          const merged = yield* seedStatusChange(mergedPost, ALL_HANDS_TEAM_ID);
          yield* db.conversationStatusChange.update({
            where: { id: theirs },
            data: { source: "person", actorMemberId: FABIA_MEMBER_ID },
          });
          yield* db.conversationStatusChange.update({
            where: { id: mine },
            data: { source: "person", actorMemberId: BRUNO_MEMBER_ID },
          });
          yield* db.conversationStatusChange.update({
            where: { id: machine },
            data: { actorMemberId: BRUNO_MEMBER_ID },
          });
          yield* db.teamMessageBoardPost.update({
            where: { id: mergedPost },
            data: { mergedIntoPostId: survivor },
          });

          const rows = yield* runZQL(
            homeQueries.sinceStatusChanges.fn({ args: { since: SINCE }, ctx: brunoContext }),
          );
          const ids = rows.map(({ id }) => id);

          expect(ids).toContain(theirs);
          expect(ids).toContain(machine);
          expect(ids).not.toContain(mine);
          expect(ids).not.toContain(merged);
        }),
      ),
    { timeout: 60_000 },
  );
});

describe("home turn state and app stream activity", () => {
  it("filters a circle's app streams on their activity row from the pinned stream", () => {
    const joins = queryJoins(
      homeQueries.aroundCircles.fn({ args: { since: SINCE }, ctx: brunoContext }),
    );

    expect(joins.find(({ path }) => path === "teamMember.team.appStreams>activity")).toMatchObject({
      flip: false,
      scalar: undefined,
    });
  });

  it("relates each since-visit run's turn state", () => {
    const relations = queryRelations(
      homeQueries.sinceAgentRuns.fn({ args: { since: SINCE }, ctx: brunoContext }),
    );

    expect(relations).toContain("memberAgentConversation.state");
  });
});

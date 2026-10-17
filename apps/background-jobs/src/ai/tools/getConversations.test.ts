import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { brunoContext, createAllDbsLayer, fabiaContext } from "@reintersect/zero/test";
import { Array, DateTime, Effect, Layer } from "effect";
import { vi } from "vitest";
import {
  minute,
  seedCardConversation,
  seedLegacyPost,
  seedToolCircle,
  TOOL_CIRCLE,
} from "./circleChatToolFixtures";
import { conversationListWhere } from "./conversationListWhere";
import { GetConversationsLive } from "./getConversations";

const SUBJECT = {
  memberId: "member-1",
  orgId: "org-1",
  userId: "user-1",
};

const TEST_TIMEOUT = { timeout: 60_000 };

const ids = <Row extends { readonly id: string }>(rows: ReadonlyArray<Row>) =>
  Array.map(rows, ({ id }) => id);

type ListParameters = Parameters<typeof GetConversationsLive>[0];

const listAs = (subject: typeof brunoContext, parameters: ListParameters = {}) =>
  GetConversationsLive({ circleIds: [TOOL_CIRCLE.id], ...parameters }).pipe(
    Effect.provideService(CurrentUser, subject),
  );

describe("GetConversations", () => {
  it.effect("opens the first page with an omitted or null cursor", () => {
    const findCursor = vi.fn(() => Effect.succeed({ id: "unused" }));
    const findCards = vi.fn((_query: { where: { AND: ReadonlyArray<unknown> } }) =>
      Effect.succeed([]),
    );
    const findPosts = vi.fn((_query: { where: { AND: ReadonlyArray<unknown> } }) =>
      Effect.succeed([]),
    );
    const layer = Layer.mergeAll(
      Layer.succeed(CurrentUser, SUBJECT),
      Layer.succeed(PrismaService, {
        conversationCard: { findMany: findCards },
        teamMessageBoardPost: {
          findFirst: findCursor,
          findMany: findPosts,
        },
      } as never),
    );

    return Effect.gen(function* () {
      yield* GetConversationsLive({});
      yield* GetConversationsLive({ cursor: null });

      expect(findCursor).not.toHaveBeenCalled();
      expect(findCards).toHaveBeenCalledTimes(2);
      expect(findPosts).toHaveBeenCalledTimes(2);

      for (const [query] of [...findCards.mock.calls, ...findPosts.mock.calls]) {
        expect(query.where.AND).toEqual([]);
      }
    }).pipe(Effect.provide(layer));
  });

  it.effect("rejects a cursor outside the authorized circle selection", () => {
    const findCursor = vi.fn(() => Effect.succeed(null));
    const findConversations = vi.fn(() => Effect.succeed([]));
    const layer = Layer.mergeAll(
      Layer.succeed(CurrentUser, SUBJECT),
      Layer.succeed(PrismaService, {
        teamMessageBoardPost: {
          findFirst: findCursor,
          findMany: findConversations,
        },
      } as never),
    );

    return Effect.gen(function* () {
      const exit = yield* GetConversationsLive({
        circleIds: ["circle-1"],
        cursor: "conversation-in-another-circle",
      }).pipe(Effect.exit);

      expect(exit).toMatchObject({
        _tag: "Failure",
        cause: {
          _tag: "Fail",
          error: {
            _tag: "InvalidGetConversationsCursorError",
            cursor: "conversation-in-another-circle",
          },
        },
      });
      expect(findCursor).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: "conversation-in-another-circle",
            team: expect.objectContaining({ id: { in: ["circle-1"] } }),
          }),
        }),
      );
      expect(findConversations).not.toHaveBeenCalled();
    }).pipe(Effect.provide(layer));
  });

  it("counts done this week from Monday when no changedSince is given", () => {
    const [where] = conversationListWhere({
      filters: { status: "doneSince" },
      now: DateTime.unsafeMake("2026-10-15T12:00:00.000Z"),
      subject: SUBJECT,
    });

    expect(where).toEqual({
      phase: "done",
      phaseChangedAt: { gte: new Date("2026-10-12T00:00:00.000Z") },
    });
  });
});

describe("GetConversations against the database", () => {
  it.effect(
    "orders by the latest message, keeps a legacy post without a card, and drops merged ones",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedToolCircle;
        yield* seedCardConversation({
          id: "card-newest",
          title: "Launch",
          lastMessageAt: minute(50),
        });
        yield* seedCardConversation({
          id: "card-oldest",
          title: "Hiring",
          lastMessageAt: minute(10),
        });
        yield* seedLegacyPost({ id: "legacy-post", title: "Board post", createdAt: minute(30) });
        yield* seedCardConversation({
          id: "card-merged",
          title: "Dupe",
          lastMessageAt: minute(60),
        });
        yield* db.teamMessageBoardPost.update({
          where: { id: "card-merged" },
          data: { mergedIntoPostId: "card-newest" },
        });

        const all = yield* listAs(brunoContext);
        const first = yield* listAs(brunoContext, { limit: 2 });
        const second = yield* listAs(brunoContext, { limit: 2, cursor: first.nextCursor });

        expect(ids(all.conversations)).toEqual(["card-newest", "legacy-post", "card-oldest"]);
        expect(all.conversations[0]).toMatchObject({
          title: "Launch",
          fromChat: true,
          lastMessageAt: minute(50),
          card: { phase: "discussing", status: "discussing", openQuestionCount: 0 },
        });
        expect(all.conversations[1]).toMatchObject({
          title: "Board post",
          fromChat: false,
          lastMessageAt: minute(30),
          card: null,
        });
        expect(ids(first.conversations)).toEqual(["card-newest", "legacy-post"]);
        expect(first).toMatchObject({ hasMore: true, nextCursor: "legacy-post" });
        expect(ids(second.conversations)).toEqual(["card-oldest"]);
        expect(second.hasMore).toBe(false);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "carries where each conversation stands",
    () =>
      Effect.gen(function* () {
        yield* seedToolCircle;
        yield* seedCardConversation({
          id: "card-waiting",
          title: "Pricing page",
          lastMessageAt: minute(20),
          phase: "waiting",
          whereStands: "Annual discount still open",
          waitingWhy: "Fabia owns the discount call",
          agreedStatement: "Launch on Friday",
          openQuestions: [
            { messageId: "q-1", askedBy: BRUNO_MEMBER_ID, addressedTo: [FABIA_MEMBER_ID] },
            { messageId: "q-2", askedBy: BRUNO_MEMBER_ID, addressedTo: [] },
          ],
          members: [{ memberId: BRUNO_MEMBER_ID }, { memberId: FABIA_MEMBER_ID, waitingOn: true }],
        });

        const { conversations } = yield* listAs(brunoContext);

        expect(conversations[0]?.card).toEqual({
          phase: "waiting",
          status: "waiting",
          whereStands: "Annual discount still open",
          waitingOn: [expect.stringContaining("Fabia")],
          waitingWhy: "Fabia owns the discount call",
          agreedStatement: "Launch on Friday",
          openQuestionCount: 2,
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "filters by each status, by phase, and by what changed since a time",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedToolCircle;
        yield* seedLegacyPost({ id: "legacy-post", title: "Board post", createdAt: minute(5) });
        yield* seedCardConversation({
          id: "needs-fabia",
          title: "Asked Fabia",
          lastMessageAt: minute(10),
          members: [
            { memberId: BRUNO_MEMBER_ID },
            { memberId: FABIA_MEMBER_ID, participant: false, waitingOn: true },
          ],
        });
        yield* seedCardConversation({
          id: "waiting-fabia",
          title: "Waiting on Fabia",
          lastMessageAt: minute(20),
          phase: "waiting",
          members: [{ memberId: BRUNO_MEMBER_ID }, { memberId: FABIA_MEMBER_ID, waitingOn: true }],
        });
        yield* seedCardConversation({
          id: "agreed",
          title: "Agreed",
          lastMessageAt: minute(30),
          phase: "agreed",
          agreedStatement: "Ship Friday",
          members: [{ memberId: FABIA_MEMBER_ID }],
        });
        yield* seedCardConversation({
          id: "done",
          title: "Done",
          lastMessageAt: minute(40),
          phase: "done",
          phaseChangedAt: minute(100),
        });
        yield* seedCardConversation({
          id: "agent-working",
          title: "Agent on it",
          lastMessageAt: minute(50),
          phase: "doing",
        });
        yield* db.memberAgentConversation.create({
          data: {
            id: "execute-run",
            memberId: FABIA_MEMBER_ID,
            organizationId: REINTERSECT_ORG_ID,
            purpose: "execute",
            initiatedFromPostId: "agent-working",
            state: { create: { ongoingStreamId: "stream-1" } },
          },
        });

        const listed = (subject: typeof brunoContext, parameters: ListParameters = {}) =>
          Effect.map(listAs(subject, parameters), ({ conversations }) => ids(conversations));

        expect(yield* listed(fabiaContext, { status: "needsMe" })).toEqual([
          "waiting-fabia",
          "needs-fabia",
        ]);
        expect(yield* listed(fabiaContext, { status: "waitingOnMe" })).toEqual(["waiting-fabia"]);
        expect(yield* listed(brunoContext, { status: "waitingOnOthers" })).toEqual([
          "waiting-fabia",
          "needs-fabia",
        ]);
        expect(yield* listed(fabiaContext, { status: "waitingOnOthers" })).toEqual([]);
        expect(yield* listed(brunoContext, { status: "agreed" })).toEqual(["agreed"]);
        expect(yield* listed(fabiaContext, { status: "agentWorking" })).toEqual(["agent-working"]);
        expect(yield* listed(brunoContext, { status: "agentWorking" })).toEqual([]);
        expect(
          yield* listed(brunoContext, { status: "doneSince", changedSince: minute(90) }),
        ).toEqual(["done"]);
        expect(
          yield* listed(brunoContext, { status: "doneSince", changedSince: minute(110) }),
        ).toEqual([]);
        expect(yield* listed(brunoContext, { phases: ["agreed", "doing"] })).toEqual([
          "agent-working",
          "agreed",
        ]);
        expect(yield* listed(brunoContext, { changedSince: minute(35) })).toEqual([
          "agent-working",
          "done",
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );
});

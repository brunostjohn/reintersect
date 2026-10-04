import { RateLimiter } from "@effect/experimental";
import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID } from "@reintersect/database/seedIds";
import { ConnectViewItemNotFoundError, NotFoundError } from "@reintersect/effect/errors";
import { CIRCLE_AGENT_ACTOR_ID, connectConversationPath } from "@reintersect/effect/schema";
import { Array, DateTime, Effect, Exit, Layer } from "effect";
import { createServerTestLayer, seedAppConversation, seedAppStream } from "#__test__/index";
import { BRUNO_OWNER_FABIA_MEMBER, seedHostCircle } from "./testFixtures";
import { loadViewConversation } from "./view";
import { loadViewConversations } from "./viewIndex";
import { loadViewReplies } from "./viewReplies";
import {
  minutesAfterBase,
  type SeedReplyOptions,
  seedAgentActor,
  seedConnection,
  seedCrossableDecision,
  seedPost,
  seedReply,
  seedThreadEvent,
} from "./viewTestFixtures";
import { ViewWindowRequest } from "./viewWindow";

const TestLayer = Layer.mergeAll(
  createServerTestLayer({ seed: true }),
  RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
);

const rowIds = (items: ReadonlyArray<{ readonly id: string }>) => Array.map(items, ({ id }) => id);

const cursorOf = (cursor: string | null) =>
  Effect.fromNullable(cursor).pipe(Effect.orDieWith(() => "expected a cursor"));

interface ThreadLink {
  readonly connectionId: string;
  readonly key: string;
  readonly postId: string;
}

const threadPage = (link: ThreadLink, request: ViewWindowRequest, limit: number) =>
  loadViewReplies({ ...link, request, limit });

describe("connect read-only view replies", () => {
  it.effect("pages replies and subreplies in sortPath order forward and backward", () =>
    Effect.gen(function* () {
      const { teamId, connectionId, key, externalActorId } = yield* seedConnection;

      const post = yield* seedPost({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        title: "Rollout",
        createdAt: minutesAfterBase(0),
      });
      const reply = (
        minutes: number,
        parent?: { readonly id: string; readonly sortPath: string },
      ) =>
        seedReply({
          postId: post.id,
          authorId: minutes % 2 === 0 ? FABIA_MEMBER_ID : externalActorId,
          createdAt: minutesAfterBase(minutes),
          text: `Reply at ${minutes}`,
          parent,
        });
      const first = yield* reply(1);
      const second = yield* reply(2);
      const firstSub = yield* reply(3, first);
      const third = yield* reply(4);
      const secondSub = yield* reply(5, second);
      const fourth = yield* reply(6);
      const link = { connectionId, key, postId: post.id };

      const head = yield* threadPage(link, ViewWindowRequest.Head(), 4);

      expect(rowIds(head.items)).toStrictEqual([first.id, firstSub.id, second.id, secondSub.id]);
      expect(head.items.slice(0, 2)).toMatchObject([
        { kind: "reply", sortPath: first.sortPath, depth: 0, rootReplyId: first.id },
        {
          kind: "reply",
          sortPath: firstSub.sortPath,
          depth: 1,
          rootReplyId: first.id,
          repliesToId: first.id,
        },
      ]);
      expect(head.previousCursor).toBeNull();
      expect(head.nextCursor).toBe(secondSub.sortPath);
      expect(head.anchorId).toBeNull();

      const rest = yield* threadPage(
        link,
        ViewWindowRequest.From({ cursor: yield* cursorOf(head.nextCursor), direction: "forward" }),
        4,
      );

      expect(rowIds(rest.items)).toStrictEqual([third.id, fourth.id]);
      expect(rest.nextCursor).toBeNull();
      expect(rest.previousCursor).toBe(third.sortPath);

      const back = yield* threadPage(
        link,
        ViewWindowRequest.From({
          cursor: yield* cursorOf(rest.previousCursor),
          direction: "backward",
        }),
        3,
      );

      expect(rowIds(back.items)).toStrictEqual([firstSub.id, second.id, secondSub.id]);
      expect(back.previousCursor).toBe(firstSub.sortPath);
      expect(back.nextCursor).toBe(secondSub.sortPath);

      const start = yield* threadPage(
        link,
        ViewWindowRequest.From({
          cursor: yield* cursorOf(back.previousCursor),
          direction: "backward",
        }),
        3,
      );

      expect(rowIds(start.items)).toStrictEqual([first.id]);
      expect(start.previousCursor).toBeNull();

      const again = yield* threadPage(
        link,
        ViewWindowRequest.From({ cursor: yield* cursorOf(start.nextCursor), direction: "forward" }),
        3,
      );

      expect(rowIds(again.items)).toStrictEqual(rowIds(back.items));

      const conversation = yield* loadViewConversation(link);

      expect(conversation.replyCount).toBe(6);
      expect(conversation.lastActivityAt).toStrictEqual(DateTime.unsafeMake(minutesAfterBase(6)));
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect(
    "centres a permalink window on a reply in the middle, at the start and at the end",
    () =>
      Effect.gen(function* () {
        const { teamId, connectionId, key } = yield* seedConnection;

        const post = yield* seedPost({
          teamId,
          authorId: BRUNO_MEMBER_ID,
          title: "Permalinks",
          createdAt: minutesAfterBase(0),
        });
        const replies = yield* Effect.forEach(Array.range(1, 7), (minutes) =>
          seedReply({
            postId: post.id,
            authorId: FABIA_MEMBER_ID,
            createdAt: minutesAfterBase(minutes),
            text: `Reply ${minutes}`,
          }),
        );
        const [r0, r1, r2, r3, r4, r5, r6] = replies;
        const sub = yield* seedReply({
          postId: post.id,
          authorId: BRUNO_MEMBER_ID,
          createdAt: minutesAfterBase(8),
          text: "Under the middle",
          parent: r3,
        });
        const internal = yield* seedReply({
          postId: post.id,
          authorId: BRUNO_MEMBER_ID,
          createdAt: minutesAfterBase(9),
          text: "Only for us",
          internal: true,
        });
        const link = { connectionId, key, postId: post.id };
        const around = (id: string) => threadPage(link, ViewWindowRequest.Around({ id }), 3);

        const middle = yield* around(r3.id);

        expect(rowIds(middle.items)).toStrictEqual([r2.id, r3.id, sub.id]);
        expect(middle.anchorId).toBe(r3.id);
        expect(middle.previousCursor).toBe(r2.sortPath);
        expect(middle.nextCursor).toBe(sub.sortPath);

        const onSubreply = yield* around(sub.id);

        expect(rowIds(onSubreply.items)).toStrictEqual([r3.id, sub.id, r4.id]);
        expect(onSubreply.anchorId).toBe(sub.id);

        const atStart = yield* around(r0.id);

        expect(rowIds(atStart.items)).toStrictEqual([r0.id, r1.id, r2.id]);
        expect(atStart.previousCursor).toBeNull();
        expect(atStart.nextCursor).toBe(r2.sortPath);

        const atEnd = yield* around(r6.id);

        expect(rowIds(atEnd.items)).toStrictEqual([r4.id, r5.id, r6.id]);
        expect(atEnd.nextCursor).toBeNull();
        expect(atEnd.previousCursor).toBe(r4.sortPath);

        const beforeMiddle = yield* threadPage(
          link,
          ViewWindowRequest.From({
            cursor: yield* cursorOf(middle.previousCursor),
            direction: "backward",
          }),
          3,
        );

        expect(rowIds(beforeMiddle.items)).toStrictEqual([r0.id, r1.id]);
        expect(beforeMiddle.previousCursor).toBeNull();

        const notFound = Exit.fail(new ConnectViewItemNotFoundError({ kind: "reply" }));

        expect(yield* Effect.exit(around("missing"))).toStrictEqual(notFound);
        expect(yield* Effect.exit(around(internal.id))).toStrictEqual(notFound);
      }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("keeps internal and agent replies and everything under them out of every page", () =>
    Effect.gen(function* () {
      const { teamId, connectionId, key, externalActorId } = yield* seedConnection;

      yield* seedAgentActor;

      const post = yield* seedPost({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        title: "Pricing",
        createdAt: minutesAfterBase(0),
      });
      const seed = (options: Omit<SeedReplyOptions, "postId">) =>
        seedReply({ postId: post.id, ...options });
      const shared = yield* seed({
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(1),
        text: "Shared",
      });
      const internal = yield* seed({
        authorId: FABIA_MEMBER_ID,
        createdAt: minutesAfterBase(2),
        text: "Internal root",
        internal: true,
      });

      yield* seed({
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(3),
        text: "Under internal",
        parent: internal,
      });

      const agent = yield* seed({
        authorId: CIRCLE_AGENT_ACTOR_ID,
        createdAt: minutesAfterBase(4),
        text: "Agent root",
      });

      yield* seed({
        authorId: FABIA_MEMBER_ID,
        createdAt: minutesAfterBase(5),
        text: "Under agent",
        parent: agent,
      });
      yield* seed({
        authorId: CIRCLE_AGENT_ACTOR_ID,
        createdAt: minutesAfterBase(6),
        text: "Agent subreply",
        parent: shared,
      });
      yield* seed({
        authorId: FABIA_MEMBER_ID,
        createdAt: minutesAfterBase(7),
        text: "Internal subreply",
        parent: shared,
        internal: true,
      });

      const sharedSub = yield* seed({
        authorId: externalActorId,
        createdAt: minutesAfterBase(8),
        text: "Shared subreply",
        parent: shared,
      });
      const last = yield* seed({
        authorId: FABIA_MEMBER_ID,
        createdAt: minutesAfterBase(9),
        text: "Last",
      });
      const link = { connectionId, key, postId: post.id };

      const first = yield* threadPage(link, ViewWindowRequest.Head(), 1);
      const second = yield* threadPage(
        link,
        ViewWindowRequest.From({ cursor: yield* cursorOf(first.nextCursor), direction: "forward" }),
        1,
      );
      const third = yield* threadPage(
        link,
        ViewWindowRequest.From({
          cursor: yield* cursorOf(second.nextCursor),
          direction: "forward",
        }),
        1,
      );
      const all = yield* threadPage(link, ViewWindowRequest.Head(), 100);

      expect([
        ...rowIds(first.items),
        ...rowIds(second.items),
        ...rowIds(third.items),
      ]).toStrictEqual([shared.id, sharedSub.id, last.id]);
      expect(third.nextCursor).toBeNull();
      expect(rowIds(all.items)).toStrictEqual([shared.id, sharedSub.id, last.id]);

      const serialized = JSON.stringify([first, second, third, all]);

      expect(serialized).not.toContain("Internal root");
      expect(serialized).not.toContain("Under internal");
      expect(serialized).not.toContain("Agent root");
      expect(serialized).not.toContain("Under agent");
      expect(serialized).not.toContain("Agent subreply");
      expect(serialized).not.toContain("Internal subreply");

      const conversation = yield* loadViewConversation(link);
      const index = yield* loadViewConversations({
        connectionId,
        key,
        request: ViewWindowRequest.Head(),
        limit: 10,
      });

      expect(conversation.replyCount).toBe(3);
      expect(conversation.lastActivityAt).toStrictEqual(DateTime.unsafeMake(minutesAfterBase(9)));
      expect(conversation.participants).toHaveLength(3);
      expect(index.items).toMatchObject([{ id: post.id, replyCount: 3 }]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("interleaves resolutions and visible mentions with replies in sortPath order", () =>
    Effect.gen(function* () {
      const { teamId, connectionId, key } = yield* seedConnection;

      const privateCircleId = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);
      const post = yield* seedPost({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        title: "Launch",
        createdAt: minutesAfterBase(0),
      });
      const weekly = yield* seedPost({
        teamId,
        authorId: FABIA_MEMBER_ID,
        title: "Weekly sync",
        createdAt: minutesAfterBase(0),
      });
      const retro = yield* seedPost({
        teamId,
        authorId: FABIA_MEMBER_ID,
        title: "Retro",
        createdAt: minutesAfterBase(0),
      });
      const retroReply = yield* seedReply({
        postId: retro.id,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(1),
        text: "See the launch thread",
      });
      const planning = yield* seedPost({
        teamId,
        authorId: FABIA_MEMBER_ID,
        title: "Planning",
        createdAt: minutesAfterBase(0),
      });
      const planningInternal = yield* seedReply({
        postId: planning.id,
        authorId: FABIA_MEMBER_ID,
        createdAt: minutesAfterBase(1),
        text: "Mentioned privately",
        internal: true,
      });
      const secret = yield* seedPost({
        teamId: privateCircleId,
        authorId: BRUNO_MEMBER_ID,
        title: "Acquisition shortlist",
        createdAt: minutesAfterBase(0),
      });

      const opening = yield* seedReply({
        postId: post.id,
        authorId: FABIA_MEMBER_ID,
        createdAt: minutesAfterBase(1),
        text: "Opening",
      });
      const firstDecisionId = yield* seedCrossableDecision({
        postId: post.id,
        titleText: "Ship on Friday",
        createdAt: minutesAfterBase(2),
      });
      const resolved = yield* seedThreadEvent({
        postId: post.id,
        kind: "postResolved",
        createdAt: minutesAfterBase(2),
        actorMemberId: BRUNO_MEMBER_ID,
        decisionId: firstDecisionId,
      });
      const followUp = yield* seedReply({
        postId: post.id,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(3),
        text: "Follow-up",
      });
      const secondDecisionId = yield* seedCrossableDecision({
        postId: post.id,
        titleText: "Ship on Monday",
        createdAt: minutesAfterBase(4),
      });
      const updated = yield* seedThreadEvent({
        postId: post.id,
        kind: "postDecisionUpdated",
        createdAt: minutesAfterBase(4),
        decisionId: secondDecisionId,
      });
      const mentioned = yield* seedThreadEvent({
        postId: post.id,
        kind: "postMentioned",
        createdAt: minutesAfterBase(5),
        actorMemberId: FABIA_MEMBER_ID,
        sourcePostId: weekly.id,
      });

      yield* seedThreadEvent({
        postId: post.id,
        kind: "postMentioned",
        createdAt: minutesAfterBase(6),
        actorMemberId: BRUNO_MEMBER_ID,
        sourcePostId: secret.id,
      });
      yield* seedThreadEvent({
        postId: post.id,
        kind: "agentExecutionStarted",
        createdAt: minutesAfterBase(7),
        actorMemberId: BRUNO_MEMBER_ID,
      });
      yield* seedThreadEvent({
        postId: post.id,
        kind: "postMentioned",
        createdAt: minutesAfterBase(8),
        actorMemberId: FABIA_MEMBER_ID,
        sourcePostId: planning.id,
        sourceCommentId: planningInternal.id,
      });

      const mentionedInReply = yield* seedThreadEvent({
        postId: post.id,
        kind: "postMentioned",
        createdAt: minutesAfterBase(9),
        actorMemberId: BRUNO_MEMBER_ID,
        sourcePostId: retro.id,
        sourceCommentId: retroReply.id,
      });
      const link = { connectionId, key, postId: post.id };

      const page = yield* threadPage(link, ViewWindowRequest.Head(), 50);

      expect(rowIds(page.items)).toStrictEqual([
        opening.id,
        resolved.id,
        followUp.id,
        updated.id,
        mentioned.id,
        mentionedInReply.id,
      ]);
      expect(page.items).toMatchObject([
        { kind: "reply", sortPath: opening.sortPath },
        {
          kind: "event",
          eventKind: "postResolved",
          sortPath: resolved.sortPath,
          createdAt: DateTime.unsafeMake(minutesAfterBase(2)),
          actor: { id: BRUNO_MEMBER_ID, kind: "member" },
          decisionId: firstDecisionId,
        },
        { kind: "reply", sortPath: followUp.sortPath },
        {
          kind: "event",
          eventKind: "postDecisionUpdated",
          actor: null,
          decisionId: secondDecisionId,
        },
        {
          kind: "event",
          eventKind: "postMentioned",
          actor: { id: FABIA_MEMBER_ID },
          source: {
            postId: weekly.id,
            title: "Weekly sync",
            viewerPath: connectConversationPath({ connectionId, key, postId: weekly.id }),
            replyId: null,
          },
        },
        {
          kind: "event",
          eventKind: "postMentioned",
          actor: { id: BRUNO_MEMBER_ID },
          source: { postId: retro.id, title: "Retro", replyId: retroReply.id },
        },
      ]);

      expect(page.resources.decisions).toMatchObject({
        [firstDecisionId]: { title: "Ship on Friday", status: "superseded" },
        [secondDecisionId]: { title: "Ship on Monday", status: "current" },
      });

      const serialized = JSON.stringify(page);

      expect(serialized).not.toContain(secret.id);
      expect(serialized).not.toContain(planning.id);

      const around = yield* threadPage(link, ViewWindowRequest.Around({ id: updated.id }), 3);

      expect(rowIds(around.items)).toStrictEqual([followUp.id, updated.id, mentioned.id]);

      const conversation = yield* loadViewConversation(link);

      expect(conversation.replyCount).toBe(2);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("answers a conversation outside the circle with NotFoundError", () =>
    Effect.gen(function* () {
      const { teamId, connectionId, key } = yield* seedConnection;

      const appStreamId = yield* seedAppStream({ teamId });
      const appPostId = yield* seedAppConversation({
        teamId,
        appStreamId,
        lastAppActivityAt: minutesAfterBase(5),
      });

      expect(
        yield* Effect.exit(
          threadPage({ connectionId, key, postId: appPostId }, ViewWindowRequest.Head(), 10),
        ),
      ).toStrictEqual(
        Exit.fail(new NotFoundError({ message: "The conversation is not part of this circle" })),
      );
    }).pipe(Effect.provide(TestLayer)),
  );
});

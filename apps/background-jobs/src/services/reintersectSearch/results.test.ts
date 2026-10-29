import { describe, expect, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import { vi } from "vitest";
import { Audience, ToolAudience } from "#ai/tools/audience";
import { AgentConversationContext } from "#ai/tools/conversationContext";
import { storyPermalink } from "#ai/tools/stories/links";
import { CONNECT_SHARED_REPLY_WHERE } from "#services/connectedCircles";
import { memberActorRow } from "#testFixtures/actors";
import { type IndexedSearchHit, makeSearchResultHydrator } from "./results";

const SUBJECT = {
  memberId: "member-1",
  orgId: "org-1",
  userId: "user-1",
};
const hit: IndexedSearchHit = {
  id: "conversation-1",
  betterTitle: "Launch plan",
  contentWithoutMarkdown: "We should launch in September.",
  _federation: { indexUid: "posts", queriesPosition: 0, weightedRankingScore: 0.9 },
};
const staleHit: IndexedSearchHit = {
  id: "conversation-stale",
  betterTitle: "Stale result",
  _federation: { indexUid: "posts", queriesPosition: 0, weightedRankingScore: 0.8 },
};
const secondHit: IndexedSearchHit = {
  id: "conversation-2",
  betterTitle: "Readiness review",
  contentWithoutMarkdown: "Review the launch checklist.",
  _federation: { indexUid: "posts", queriesPosition: 0, weightedRankingScore: 0.7 },
};
const circle = {
  description: null,
  emoji: "🚀",
  id: "circle-1",
  name: "Launch",
  slug: "launch",
};

const makeHydrator = (postFindMany: ReturnType<typeof vi.fn>) =>
  makeSearchResultHydrator({
    teamMessageBoardPost: { findMany: postFindMany },
    teamMessageBoardPostDecision: { findMany: () => Effect.succeed([]) },
    member: { findMany: () => Effect.succeed([]) },
    teamMessageBoardPostComment: { findMany: () => Effect.succeed([]) },
  } as never);

describe("hydrateSearchResults", () => {
  it.effect("re-authorizes indexed hits and returns current database identity", () => {
    const postFindMany = vi.fn(() =>
      Effect.succeed([
        {
          id: "conversation-2",
          createdAt: new Date("2026-08-20T09:00:00.000Z"),
          teamId: "circle-1",
          author: memberActorRow({
            id: "member-grace",
            user: { firstName: "Grace", lastName: "Hopper", name: "Grace Hopper" },
          }),
        },
        {
          id: "conversation-1",
          createdAt: new Date("2026-08-20T10:00:00.000Z"),
          teamId: "circle-1",
          author: memberActorRow({
            id: "member-ada",
            user: { firstName: "Ada", lastName: "Lovelace", name: "Ada Lovelace" },
          }),
        },
      ]),
    );

    return makeHydrator(postFindMany)({
      appInstalls: [],
      circles: [circle],
      hits: [hit, staleHit, secondHit],
      subject: SUBJECT,
    }).pipe(
      Effect.tap((results) =>
        Effect.sync(() => {
          expect(results).toMatchObject([
            {
              kind: "conversation",
              id: "conversation-1",
              title: "Launch plan",
              excerpt: "We should launch in September.",
              authorName: "Ada Lovelace",
              circle: { id: "circle-1", name: "Launch" },
            },
            {
              kind: "conversation",
              id: "conversation-2",
              title: "Readiness review",
              authorName: "Grace Hopper",
            },
          ]);
          expect(postFindMany).toHaveBeenCalledWith(
            expect.objectContaining({
              where: {
                id: { in: ["conversation-1", "conversation-stale", "conversation-2"] },
                team: expect.objectContaining({
                  orgId: "org-1",
                  teamMembers: {
                    some: expect.objectContaining({ disabled: false, memberId: "member-1" }),
                  },
                }),
              },
            }),
          );
        }),
      ),
    );
  });

  it.effect("drops a stale or inaccessible index hit that Postgres does not authorize", () => {
    const postFindMany = vi.fn(() => Effect.succeed([]));

    return makeHydrator(postFindMany)({
      appInstalls: [],
      circles: [circle],
      hits: [hit],
      subject: SUBJECT,
    }).pipe(Effect.tap((results) => Effect.sync(() => expect(results).toEqual([]))));
  });
});

describe("hydrateSearchResults in a connected circle", () => {
  const replyHit: IndexedSearchHit = {
    id: "reply-1",
    contentWithoutMarkdown: "Thursday works for us.",
    _federation: { indexUid: "comments", queriesPosition: 0, weightedRankingScore: 0.9 },
  };
  const circleTurn = Audience.Circle({
    circleId: "circle-1",
    allowedCircleIds: ["circle-1"],
    sourcePostId: "conversation-1",
    sourceReplyId: Option.none(),
  });

  const hydrateReplies = (audience: Audience) => {
    const replyFindMany = vi.fn((_args: unknown) => Effect.succeed([]));

    return makeSearchResultHydrator({
      teamMessageBoardPost: { findMany: () => Effect.succeed([]) },
      teamMessageBoardPostDecision: { findMany: () => Effect.succeed([]) },
      member: { findMany: () => Effect.succeed([]) },
      teamMessageBoardPostComment: { findMany: replyFindMany },
    } as never)({ appInstalls: [], circles: [circle], hits: [replyHit], subject: SUBJECT }).pipe(
      Effect.provideService(ToolAudience, audience),
      Effect.provideService(AgentConversationContext, {
        memory: { connectedCircle: true },
      } as never),
      Effect.as(replyFindMany),
    );
  };

  it.effect("re-authorizes reply hits against the shared reply rule for a circle agent turn", () =>
    Effect.gen(function* () {
      const replyFindMany = yield* hydrateReplies(circleTurn);

      expect(replyFindMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining(CONNECT_SHARED_REPLY_WHERE) }),
      );
    }),
  );

  it.effect("keeps every reply hit for a member's own chat", () =>
    Effect.gen(function* () {
      const replyFindMany = yield* hydrateReplies(Audience.Caller());

      expect(replyFindMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.not.objectContaining({ internal: false }) }),
      );
    }),
  );
});

describe("hydrateSearchResults for stories", () => {
  const EXCERPT = "pricing ".repeat(100);
  const storyHit: IndexedSearchHit = {
    id: "story-1-ungated",
    storyId: "story-1",
    gate: null,
    title: "Title the index still has",
    _formatted: { text: EXCERPT },
    _federation: { indexUid: "stories", queriesPosition: 0, weightedRankingScore: 0.9 },
  };
  const orphanHit: IndexedSearchHit = {
    id: "story-orphan",
    _federation: { indexUid: "stories", queriesPosition: 0, weightedRankingScore: 0.8 },
  };

  const hydrateStories = (storyFindMany: ReturnType<typeof vi.fn>) =>
    makeSearchResultHydrator({
      teamMessageBoardPost: { findMany: () => Effect.succeed([]) },
      teamMessageBoardPostDecision: { findMany: () => Effect.succeed([]) },
      member: { findMany: () => Effect.succeed([]) },
      teamMessageBoardPostComment: { findMany: () => Effect.succeed([]) },
      story: { findMany: storyFindMany },
    } as never)({
      appInstalls: [],
      circles: [circle],
      hits: [storyHit, orphanHit],
      subject: SUBJECT,
    });

  it.effect("re-reads a story hit from Postgres, caps its excerpt and links the story", () => {
    const storyFindMany = vi.fn((_args: unknown) =>
      Effect.succeed([
        {
          id: "story-1",
          audienceKind: "workspace",
          audienceTeamId: null,
          audiencePairAId: null,
          audiencePairBId: null,
          audienceAgentConversationId: null,
          audienceMemberId: null,
          emoji: null,
          title: "Pricing page refresh",
          phase: "waiting",
          whereStands: null,
        },
      ]),
    );

    return hydrateStories(storyFindMany).pipe(
      Effect.tap((results) =>
        Effect.sync(() => {
          expect(results).toStrictEqual([
            {
              kind: "story",
              storyId: "story-1",
              emoji: null,
              excerpt: EXCERPT.trim().slice(0, 600),
              phase: "waiting",
              title: "Pricing page refresh",
              url: storyPermalink("story-1"),
              whereStands: null,
            },
          ]);
          expect(storyFindMany).toHaveBeenCalledWith(
            expect.objectContaining({
              where: {
                AND: [
                  expect.objectContaining({
                    organizationId: "org-1",
                    dismissedAt: null,
                    mergedIntoStoryId: null,
                    archivedAt: null,
                  }),
                  { id: { in: ["story-1"] } },
                ],
              },
            }),
          );
        }),
      ),
    );
  });

  it.effect("drops a story hit Postgres no longer lets the caller read", () =>
    hydrateStories(vi.fn((_args: unknown) => Effect.succeed([]))).pipe(
      Effect.tap((results) => Effect.sync(() => expect(results).toStrictEqual([]))),
    ),
  );

  it.effect("does not query stories when no story matched", () => {
    const storyFindMany = vi.fn((_args: unknown) => Effect.succeed([]));

    return makeSearchResultHydrator({
      teamMessageBoardPost: { findMany: () => Effect.succeed([]) },
      teamMessageBoardPostDecision: { findMany: () => Effect.succeed([]) },
      member: { findMany: () => Effect.succeed([]) },
      teamMessageBoardPostComment: { findMany: () => Effect.succeed([]) },
      story: { findMany: storyFindMany },
    } as never)({ appInstalls: [], circles: [circle], hits: [hit], subject: SUBJECT }).pipe(
      Effect.tap(() => Effect.sync(() => expect(storyFindMany).not.toHaveBeenCalled())),
    );
  });
});

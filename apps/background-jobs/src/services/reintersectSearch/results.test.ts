import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { vi } from "vitest";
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

    return makeHydrator(postFindMany)({ circles: [circle], hits: [hit], subject: SUBJECT }).pipe(
      Effect.tap((results) => Effect.sync(() => expect(results).toEqual([]))),
    );
  });
});

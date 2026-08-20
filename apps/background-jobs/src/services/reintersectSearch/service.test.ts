import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { MeilisearchService } from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { ReintersectSearch } from "#services/reintersectSearch/service";

const SUBJECT = {
  memberId: "member-1",
  orgId: "org-1",
  userId: "user-1",
};
const circle = {
  description: "Launch planning",
  emoji: "🚀",
  id: "circle-1",
  name: "Launch",
  slug: "launch",
};

interface LayerOptions {
  readonly activeCaller?: boolean;
  readonly conversations?: ReadonlyArray<unknown>;
  readonly federatedSearch: ReturnType<typeof vi.fn>;
}

const makeLayer = ({ activeCaller = true, conversations = [], federatedSearch }: LayerOptions) =>
  ReintersectSearch.DefaultWithoutDependencies.pipe(
    Layer.provide(
      Layer.mergeAll(
        Layer.succeed(MeilisearchService, { federatedSearch } as never),
        Layer.succeed(PrismaService, {
          team: { findMany: () => Effect.succeed([circle]) },
          teamMessageBoardPost: { findMany: () => Effect.succeed(conversations) },
          teamMessageBoardPostComment: { findMany: () => Effect.succeed([]) },
          teamMessageBoardPostDecision: { findMany: () => Effect.succeed([]) },
          member: {
            findFirst: () => Effect.succeed(activeCaller ? { id: SUBJECT.memberId } : null),
            findMany: () => Effect.succeed([]),
          },
        } as never),
      ),
    ),
  );

describe("ReintersectSearch", () => {
  it.effect("does not search after the caller is removed from the workspace", () => {
    const federatedSearch = vi.fn(() => Effect.succeed({ hits: [] }));

    return Effect.gen(function* () {
      const search = yield* ReintersectSearch;

      const page = yield* search.search({
        input: { kinds: ["person"], query: "Ada" },
        subject: SUBJECT,
      });

      expect(page).toEqual({ hasMore: false, results: [] });
      expect(federatedSearch).not.toHaveBeenCalled();
    }).pipe(Effect.provide(makeLayer({ activeCaller: false, federatedSearch })));
  });

  it.effect("treats empty optional scopes as omitted", () => {
    const federatedSearch = vi.fn(() => Effect.succeed({ hits: [] }));

    return Effect.gen(function* () {
      const search = yield* ReintersectSearch;

      yield* search.search({
        input: { circleIds: [], kinds: [], query: "launch" },
        subject: SUBJECT,
      });

      expect(federatedSearch).toHaveBeenCalledOnce();
      expect(federatedSearch).toHaveBeenCalledWith(
        expect.objectContaining({
          queries: expect.arrayContaining([
            expect.objectContaining({
              indexUid: "posts",
              filter: expect.stringContaining("circle-1"),
            }),
            expect.objectContaining({ indexUid: "comments" }),
            expect.objectContaining({ indexUid: "decisions" }),
            expect.objectContaining({ indexUid: "circles" }),
            expect.objectContaining({ indexUid: "members" }),
          ]),
        }),
      );
    }).pipe(Effect.provide(makeLayer({ federatedSearch })));
  });

  it.effect("does not search circle-bound indexes for inaccessible requested circles", () => {
    const federatedSearch = vi.fn(() => Effect.succeed({ hits: [] }));

    return Effect.gen(function* () {
      const search = yield* ReintersectSearch;

      const page = yield* search.search({
        input: {
          circleIds: ["circle-2"],
          kinds: ["conversation", "decision", "reply", "circle"],
          query: "private topic",
        },
        subject: SUBJECT,
      });

      expect(page).toEqual({ hasMore: false, results: [] });
      expect(federatedSearch).not.toHaveBeenCalled();
    }).pipe(Effect.provide(makeLayer({ federatedSearch })));
  });

  it.effect("decodes and hydrates a realistic federated conversation hit", () => {
    const federatedSearch = vi.fn(() =>
      Effect.succeed({
        hits: [
          {
            id: "post-1",
            betterTitle: "September launch plan",
            _formatted: { contentWithoutMarkdown: "Matched launch excerpt" },
            _federation: {
              indexUid: "posts",
              queriesPosition: 0,
              weightedRankingScore: 0.91,
            },
          },
        ],
      }),
    );
    const conversations = [
      {
        id: "post-1",
        createdAt: new Date("2026-08-20T09:00:00.000Z"),
        teamId: "circle-1",
        author: {
          user: { firstName: "Ada", lastName: "Lovelace", name: null },
        },
      },
    ];

    return Effect.gen(function* () {
      const search = yield* ReintersectSearch;

      const page = yield* search.search({
        input: { kinds: ["conversation"], query: "launch" },
        subject: SUBJECT,
      });

      expect(page).toEqual({
        hasMore: false,
        results: [
          {
            kind: "conversation",
            authorName: "Ada Lovelace",
            circle: {
              emoji: "🚀",
              id: "circle-1",
              name: "Launch",
              slug: "launch",
            },
            createdAt: new Date("2026-08-20T09:00:00.000Z"),
            excerpt: "Matched launch excerpt",
            id: "post-1",
            title: "September launch plan",
          },
        ],
      });
    }).pipe(Effect.provide(makeLayer({ conversations, federatedSearch })));
  });

  it.effect("rejects malformed federated hits before hydration", () => {
    const federatedSearch = vi.fn(() =>
      Effect.succeed({
        hits: [{ id: "post-1", _federation: { indexUid: "posts" } }],
      }),
    );

    return Effect.gen(function* () {
      const search = yield* ReintersectSearch;

      const exit = yield* search
        .search({
          input: { kinds: ["conversation"], query: "launch" },
          subject: SUBJECT,
        })
        .pipe(Effect.exit);

      expect(exit).toMatchObject({
        _tag: "Failure",
        cause: { _tag: "Fail", error: { _tag: "ParseError" } },
      });
    }).pipe(Effect.provide(makeLayer({ federatedSearch })));
  });
});

import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { circleAgentReader } from "@reintersect/database/circleAgent";
import { agentChatStoryGate, getMessagePermalink, StoryAudience } from "@reintersect/effect/schema";
import { appObjectsAccessFilter, MeilisearchService } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { Effect, Exit, HashSet, Layer, Option } from "effect";
import { beforeEach, vi } from "vitest";
import { Audience, ChatReaders, ToolAudience } from "#ai/tools/audience";
import { AgentConversationContext } from "#ai/tools/conversationContext";
import { storyPermalink } from "#ai/tools/stories/links";
import { ReintersectSearch } from "#services/reintersectSearch/service";
import {
  type DirectMessagePair,
  DirectMessageReach,
  DirectMessageReadUnrecordedError,
} from "#services/reintersectSearch/types";
import { memberActorRow } from "#testFixtures/actors";

const storyAccess = vi.hoisted(() => ({
  readable: vi.fn(),
  sealed: vi.fn(),
  everyReader: vi.fn(),
  gatesFor: vi.fn(),
}));

vi.mock("#ai/tools/stories/access", async (importOriginal) => {
  const effect = await import("effect");

  return {
    ...(await importOriginal<object>()),
    agentChatSealed: (options: unknown) => effect.Effect.suspend(() => storyAccess.sealed(options)),
    readableStoriesWhere: effect.Effect.suspend(() => storyAccess.readable()),
    storiesEveryReaderCanRead: (options: unknown) =>
      effect.Effect.suspend(() => storyAccess.everyReader(options)),
    storyGatesFor: (storyId: string) => effect.Effect.suspend(() => storyAccess.gatesFor(storyId)),
  };
});

const READABLE_STORIES = { id: { in: ["story-readable-marker"] } };

beforeEach(() => {
  storyAccess.readable.mockClear().mockReturnValue(Effect.succeed(READABLE_STORIES));
  storyAccess.sealed.mockClear().mockReturnValue(Effect.succeed(false));
  storyAccess.everyReader.mockClear().mockReturnValue(Effect.succeed(HashSet.empty()));
  storyAccess.gatesFor.mockClear().mockReturnValue(Effect.succeed([]));
});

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
  readonly appInstalls?: ReturnType<typeof vi.fn>;
  readonly conversations?: ReadonlyArray<unknown>;
  readonly directMessages?: ReadonlyArray<unknown>;
  readonly federatedSearch: ReturnType<typeof vi.fn>;
  readonly replies?: ReadonlyArray<unknown>;
  readonly storyFindMany?: ReturnType<typeof vi.fn>;
}

const noAppInstalls = () => vi.fn((_args: unknown) => Effect.succeed([]));

const makeLayer = ({
  activeCaller = true,
  appInstalls = noAppInstalls(),
  conversations = [],
  directMessages = [],
  federatedSearch,
  replies = [],
  storyFindMany = vi.fn((_args: unknown) => Effect.succeed([])),
}: LayerOptions) =>
  ReintersectSearch.DefaultWithoutDependencies.pipe(
    Layer.provide(
      Layer.mergeAll(
        Layer.succeed(MeilisearchService, { federatedSearch } as never),
        Layer.succeed(PrismaService, {
          appInstall: { findMany: appInstalls },
          team: { findMany: () => Effect.succeed([circle]) },
          teamMessageBoardPost: { findMany: () => Effect.succeed(conversations) },
          teamMessageBoardPostComment: { findMany: () => Effect.succeed(replies) },
          teamMessageBoardPostDecision: { findMany: () => Effect.succeed([]) },
          member: {
            findFirst: () => Effect.succeed(activeCaller ? { id: SUBJECT.memberId } : null),
            findMany: () => Effect.succeed([]),
          },
          memberChatMessage: { findMany: () => Effect.succeed(directMessages) },
          story: { findMany: storyFindMany },
        } as never),
      ),
    ),
  );

interface FederatedRequest {
  readonly queries: ReadonlyArray<{ readonly filter?: string; readonly indexUid: string }>;
}

const appObjectsFilter = (federatedSearch: ReturnType<typeof vi.fn>) =>
  (federatedSearch.mock.lastCall?.[0] as FederatedRequest | undefined)?.queries.find(
    ({ indexUid }) => indexUid === "appObjects",
  )?.filter;

const circleAudience = Audience.Circle({
  circleId: "circle-1",
  allowedCircleIds: ["circle-1"],
  sourcePostId: "post-1",
  sourceReplyId: Option.none(),
});

const storiesFilter = (federatedSearch: ReturnType<typeof vi.fn>) =>
  (federatedSearch.mock.lastCall?.[0] as FederatedRequest | undefined)?.queries.find(
    ({ indexUid }) => indexUid === "stories",
  )?.filter;

const storyHit = (id: string, storyId: string, gate: string | null) => ({
  id,
  storyId,
  gate,
  _formatted: { text: `Matched in ${storyId}` },
  _federation: { indexUid: "stories", queriesPosition: 0, weightedRankingScore: 0.8 },
});

const storyRow = (id: string) => ({
  id,
  audienceKind: "workspace",
  audienceTeamId: null,
  audiencePairAId: null,
  audiencePairBId: null,
  audienceAgentConversationId: null,
  audienceMemberId: null,
  emoji: "🧭",
  title: `Current title of ${id}`,
  phase: "doing",
  whereStands: `Where ${id} stands`,
});

const storyResult = (storyId: string) => ({
  kind: "story",
  storyId,
  emoji: "🧭",
  excerpt: `Matched in ${storyId}`,
  phase: "doing",
  title: `Current title of ${storyId}`,
  url: storyPermalink(storyId),
  whereStands: `Where ${storyId} stands`,
});

const sharedAgentChat = (conversationId: string) =>
  Effect.provideService(AgentConversationContext, {
    conversationId,
    memory: { privateConversation: false, connectedCircle: false },
  } as never);

const recordedPairs = () => vi.fn((_pairs: ReadonlyArray<DirectMessagePair>) => Effect.void);

const askerReach =
  (recordPairs: ReturnType<typeof recordedPairs>, askerMemberId = SUBJECT.memberId) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    effect.pipe(
      Effect.provideService(ToolAudience, circleAudience),
      Effect.provideService(DirectMessageReach, { askerMemberId, recordPairs }),
    );

const directMessageFilters = (federatedSearch: ReturnType<typeof vi.fn>) =>
  (federatedSearch.mock.calls as ReadonlyArray<ReadonlyArray<FederatedRequest>>).map(
    ([request]) => request?.queries.find(({ indexUid }) => indexUid === "directMessages")?.filter,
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

  it.effect("keeps direct messages out of a search made outside a direct conversation", () => {
    const federatedSearch = vi.fn(() => Effect.succeed({ hits: [] }));

    return Effect.gen(function* () {
      const search = yield* ReintersectSearch;

      yield* search.search({ input: { query: "invoice" }, subject: SUBJECT });
      yield* search.search({ input: { query: "invoice" }, subject: SUBJECT }).pipe(
        Effect.provideService(
          ToolAudience,
          Audience.Circle({
            circleId: "circle-1",
            allowedCircleIds: ["circle-1"],
            sourcePostId: "post-1",
            sourceReplyId: Option.none(),
          }),
        ),
      );
      const explicit = yield* search.search({
        input: { kinds: ["directMessage"], query: "invoice" },
        subject: SUBJECT,
      });

      expect(explicit).toEqual({ hasMore: false, results: [] });
      expect(federatedSearch).toHaveBeenCalledTimes(2);
      expect(federatedSearch).not.toHaveBeenCalledWith(
        expect.objectContaining({
          queries: expect.arrayContaining([
            expect.objectContaining({ indexUid: "directMessages" }),
          ]),
        }),
      );
    }).pipe(Effect.provide(makeLayer({ federatedSearch })));
  });

  it.effect("searches the direct conversation only for the two people answering in it", () => {
    const federatedSearch = vi.fn(() => Effect.succeed({ hits: [] }));
    const between = (memberIds: readonly [string, string]) =>
      Audience.Pair({ memberIds, allowedCircleIds: ["circle-1"], sourceMessageId: "message-1" });

    return Effect.gen(function* () {
      const search = yield* ReintersectSearch;

      yield* search
        .search({ input: { kinds: ["directMessage"], query: "invoice" }, subject: SUBJECT })
        .pipe(Effect.provideService(ToolAudience, between(["member-1", "member-2"])));
      const stranger = yield* search
        .search({ input: { kinds: ["directMessage"], query: "invoice" }, subject: SUBJECT })
        .pipe(Effect.provideService(ToolAudience, between(["member-2", "member-3"])));

      expect(stranger).toEqual({ hasMore: false, results: [] });
      expect(federatedSearch).toHaveBeenCalledOnce();
      expect(federatedSearch).toHaveBeenCalledWith(
        expect.objectContaining({
          queries: [
            expect.objectContaining({
              indexUid: "directMessages",
              filter:
                'orgId = "org-1" AND participantMemberIds = "member-1" AND participantMemberIds = "member-2"',
            }),
          ],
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
        author: memberActorRow({
          id: "member-ada",
          user: { firstName: "Ada", lastName: "Lovelace" },
        }),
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
            url: `${appUrl}/circles/launch/conversation/post-1`,
          },
        ],
      });
    }).pipe(Effect.provide(makeLayer({ conversations, federatedSearch })));
  });

  it.effect("links a matched sub-reply at its nested permalink anchor", () => {
    const federatedSearch = vi.fn(() =>
      Effect.succeed({
        hits: [
          {
            id: "reply-2",
            _formatted: { contentWithoutMarkdown: "Matched nested reply" },
            _federation: {
              indexUid: "comments",
              queriesPosition: 0,
              weightedRankingScore: 0.88,
            },
          },
        ],
      }),
    );
    const replies = [
      {
        id: "reply-2",
        createdAt: new Date("2026-08-20T10:01:00.000Z"),
        repliesToId: "reply-1",
        author: memberActorRow({
          id: "member-grace",
          user: { firstName: "Grace", lastName: "Hopper" },
        }),
        post: {
          id: "post-1",
          teamId: "circle-1",
          title: { type: "doc", content: [{ type: "text", text: "September launch plan" }] },
        },
      },
    ];

    return Effect.gen(function* () {
      const search = yield* ReintersectSearch;

      const page = yield* search.search({
        input: { kinds: ["reply"], query: "nested" },
        subject: SUBJECT,
      });

      expect(page.results).toEqual([
        expect.objectContaining({
          kind: "reply",
          conversationId: "post-1",
          id: "reply-2",
          url: `${appUrl}/circles/launch/conversation/post-1#reply-reply-1-subreply-reply-2`,
        }),
      ]);
    }).pipe(Effect.provide(makeLayer({ federatedSearch, replies })));
  });

  it.effect("finds app objects under the palette's rule and labels them with their app", () => {
    const federatedSearch = vi.fn((_request: FederatedRequest) =>
      Effect.succeed({
        hits: [
          {
            id: "object-1",
            installId: "install-tasks",
            kind: "task",
            externalId: "TASK-42",
            title: "Ship the onboarding checklist",
            subtitle: null,
            url: "https://tasks.example.com/tasks/TASK-42",
            _formatted: { body: "Invite teammates" },
            _federation: { indexUid: "appObjects", queriesPosition: 0, weightedRankingScore: 0.9 },
          },
          {
            id: "object-gone",
            installId: "install-uninstalled",
            kind: "task",
            externalId: "TASK-7",
            title: "Old task",
            url: "https://tasks.example.com/tasks/TASK-7",
            _federation: { indexUid: "appObjects", queriesPosition: 0, weightedRankingScore: 0.8 },
          },
        ],
      }),
    );
    const appInstalls = vi.fn((_args: unknown) =>
      Effect.succeed([{ id: "install-tasks", appId: "app-tasks", app: { name: "Tasks" } }]),
    );

    return Effect.gen(function* () {
      const search = yield* ReintersectSearch;

      const page = yield* search.search({ input: { query: "onboarding" }, subject: SUBJECT });

      expect(appObjectsFilter(federatedSearch)).toBe(
        `${appObjectsAccessFilter({ circleIds: ["circle-1"], devMemberId: SUBJECT.memberId, orgId: SUBJECT.orgId })} AND installId IN ["install-tasks"]`,
      );
      expect(page.results).toStrictEqual([
        expect.objectContaining({
          kind: "appObject",
          appName: "Tasks",
          externalId: "TASK-42",
          id: "object-1",
          objectKind: "task",
          subtitle: null,
          url: "https://tasks.example.com/tasks/TASK-42",
        }),
      ]);
    }).pipe(Effect.provide(makeLayer({ appInstalls, federatedSearch })));
  });

  it.effect("does not query app objects when no install is live", () => {
    const federatedSearch = vi.fn((_request: FederatedRequest) => Effect.succeed({ hits: [] }));

    return Effect.gen(function* () {
      const search = yield* ReintersectSearch;

      yield* search.search({ input: { query: "onboarding" }, subject: SUBJECT });
      const only = yield* search.search({
        input: { kinds: ["appObject"], query: "onboarding" },
        subject: SUBJECT,
      });

      expect(appObjectsFilter(federatedSearch)).toBeUndefined();
      expect(only).toEqual({ hasMore: false, results: [] });
      expect(federatedSearch).toHaveBeenCalledOnce();
    }).pipe(Effect.provide(makeLayer({ federatedSearch })));
  });

  it.effect("searches only workspace installs for a circle and none in a connected circle", () => {
    const federatedSearch = vi.fn((_request: FederatedRequest) => Effect.succeed({ hits: [] }));
    const appInstalls = vi.fn((_args: unknown) =>
      Effect.succeed([{ id: "install-tasks", appId: "app-tasks", app: { name: "Tasks" } }]),
    );
    const inCircle =
      (connectedCircle: boolean) =>
      <A, E, R>(effect: Effect.Effect<A, E, R>) =>
        effect.pipe(
          Effect.provideService(ToolAudience, circleAudience),
          Effect.provideService(AgentConversationContext, { memory: { connectedCircle } } as never),
        );

    return Effect.gen(function* () {
      const search = yield* ReintersectSearch;

      yield* search
        .search({ input: { query: "onboarding" }, subject: SUBJECT })
        .pipe(inCircle(false));

      expect(appObjectsFilter(federatedSearch)).toBe(
        'orgId = "org-1" AND installKind = "workspace" AND (visibility = "workspace" OR circleIds IN ["circle-1"]) AND installId IN ["install-tasks"]',
      );
      expect(appInstalls).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ OR: [{ kind: "Workspace" }] }),
        }),
      );

      yield* search
        .search({ input: { query: "onboarding" }, subject: SUBJECT })
        .pipe(inCircle(true));

      expect(appInstalls).toHaveBeenCalledOnce();
      expect(appObjectsFilter(federatedSearch)).toBeUndefined();
    }).pipe(Effect.provide(makeLayer({ appInstalls, federatedSearch })));
  });

  it.effect("searches the asker's direct conversations only when the circle turn opts in", () => {
    const federatedSearch = vi.fn(() => Effect.succeed({ hits: [] }));
    const recordPairs = recordedPairs();

    return Effect.gen(function* () {
      const search = yield* ReintersectSearch;

      yield* search
        .search({ input: { query: "invoice" }, subject: SUBJECT })
        .pipe(askerReach(recordPairs));
      yield* search
        .search({ input: { query: "invoice", includeDirectMessages: true }, subject: SUBJECT })
        .pipe(Effect.provideService(ToolAudience, circleAudience));
      yield* search
        .search({ input: { query: "invoice", includeDirectMessages: true }, subject: SUBJECT })
        .pipe(askerReach(recordPairs, "member-2"));
      yield* search
        .search({ input: { query: "invoice", includeDirectMessages: true }, subject: SUBJECT })
        .pipe(askerReach(recordPairs));
      yield* search
        .search({
          input: { kinds: ["conversation"], query: "invoice", includeDirectMessages: true },
          subject: SUBJECT,
        })
        .pipe(askerReach(recordPairs));

      const askerFilter = 'orgId = "org-1" AND participantMemberIds = "member-1"';

      expect(directMessageFilters(federatedSearch)).toEqual([
        undefined,
        undefined,
        undefined,
        askerFilter,
        askerFilter,
      ]);
      expect(recordPairs).not.toHaveBeenCalled();
    }).pipe(Effect.provide(makeLayer({ federatedSearch })));
  });

  it.effect("records every direct conversation a search returns before returning it", () => {
    const hit = (id: string) => ({
      id,
      _formatted: { text: `Matched ${id}` },
      _federation: { indexUid: "directMessages", queriesPosition: 0, weightedRankingScore: 0.8 },
    });
    const federatedSearch = vi.fn(() =>
      Effect.succeed({ hits: [hit("dm-1"), hit("dm-2"), hit("dm-3")] }),
    );
    const message = (id: string, fromMemberId: string, toMemberId: string) => ({
      id,
      createdAt: new Date("2026-08-20T09:00:00.000Z"),
      fromMemberId,
      toMemberId,
      fromMember: { user: { firstName: "Ada", lastName: "Lovelace" } },
    });
    const directMessages = [
      message("dm-1", "member-1", "member-2"),
      message("dm-2", "member-3", "member-1"),
      message("dm-3", "member-2", "member-1"),
    ];
    const recordPairs = recordedPairs();

    return Effect.gen(function* () {
      const search = yield* ReintersectSearch;

      const page = yield* search
        .search({
          input: { kinds: ["directMessage"], query: "invoice", includeDirectMessages: true },
          subject: SUBJECT,
        })
        .pipe(askerReach(recordPairs));

      expect(recordPairs).toHaveBeenCalledOnce();
      expect(recordPairs).toHaveBeenCalledWith([
        ["member-1", "member-2"],
        ["member-1", "member-3"],
      ]);
      expect(page.results).toEqual([
        expect.objectContaining({
          kind: "directMessage",
          id: "dm-1",
          url: getMessagePermalink({ origin: appUrl, personId: "member-2", messageId: "dm-1" }),
        }),
        expect.objectContaining({
          kind: "directMessage",
          id: "dm-2",
          url: getMessagePermalink({ origin: appUrl, personId: "member-3", messageId: "dm-2" }),
        }),
        expect.objectContaining({
          kind: "directMessage",
          id: "dm-3",
          url: getMessagePermalink({ origin: appUrl, personId: "member-2", messageId: "dm-3" }),
        }),
      ]);
    }).pipe(Effect.provide(makeLayer({ directMessages, federatedSearch })));
  });

  it.effect("fails the search when the direct messages it found can't be recorded", () => {
    const federatedSearch = vi.fn(() =>
      Effect.succeed({
        hits: [
          {
            id: "dm-1",
            _federation: {
              indexUid: "directMessages",
              queriesPosition: 0,
              weightedRankingScore: 0.8,
            },
          },
        ],
      }),
    );
    const directMessages = [
      {
        id: "dm-1",
        createdAt: new Date("2026-08-20T09:00:00.000Z"),
        fromMemberId: "member-1",
        toMemberId: "member-2",
        fromMember: { user: { firstName: "Ada", lastName: "Lovelace" } },
      },
    ];
    const unrecorded = new DirectMessageReadUnrecordedError({ message: "Not recorded" });

    return Effect.gen(function* () {
      const search = yield* ReintersectSearch;

      const exit = yield* search
        .search({
          input: { kinds: ["directMessage"], query: "invoice", includeDirectMessages: true },
          subject: SUBJECT,
        })
        .pipe(
          Effect.provideService(ToolAudience, circleAudience),
          Effect.provideService(DirectMessageReach, {
            askerMemberId: SUBJECT.memberId,
            recordPairs: () => Effect.fail(unrecorded),
          }),
          Effect.exit,
        );

      expect(exit).toStrictEqual(Exit.fail(unrecorded));
    }).pipe(Effect.provide(makeLayer({ directMessages, federatedSearch })));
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

  it.effect(
    "searches stories by the member's own reach and only ungated text for anyone else",
    () => {
      const federatedSearch = vi.fn((_request: FederatedRequest) => Effect.succeed({ hits: [] }));
      const input = { kinds: ["story"] as const, query: "pricing" };
      const pair = Audience.Pair({
        memberIds: ["member-1", "member-2"],
        allowedCircleIds: ["circle-1"],
        sourceMessageId: "message-1",
      });
      const chatReaders = Option.some({
        conversationId: "chat-1",
        organizationId: SUBJECT.orgId,
        memberIds: ["member-1", "member-2"],
        circleIds: ["circle-1"],
      });

      return Effect.gen(function* () {
        const search = yield* ReintersectSearch;

        yield* search.search({ input, subject: SUBJECT });
        const asMember = storiesFilter(federatedSearch);
        yield* search
          .search({ input, subject: SUBJECT })
          .pipe(Effect.provideService(ToolAudience, circleAudience));
        const inCircle = storiesFilter(federatedSearch);
        yield* search
          .search({ input, subject: SUBJECT })
          .pipe(Effect.provideService(ToolAudience, pair));
        const inPair = storiesFilter(federatedSearch);
        yield* search
          .search({ input, subject: SUBJECT })
          .pipe(Effect.provideService(ChatReaders, chatReaders));
        const inSharedChat = storiesFilter(federatedSearch);
        yield* search.search({ input, subject: circleAgentReader({ orgId: SUBJECT.orgId }) });
        const personless = storiesFilter(federatedSearch);

        expect(asMember).toBe(
          'orgId = "org-1" AND (workspace = true OR readerMemberIds = "member-1")',
        );
        expect([inCircle, inPair, inSharedChat, personless]).toStrictEqual([
          'orgId = "org-1" AND gate IS NULL',
          'orgId = "org-1" AND gate IS NULL',
          'orgId = "org-1" AND gate IS NULL',
          'orgId = "org-1" AND gate IS NULL',
        ]);
      }).pipe(Effect.provide(makeLayer({ federatedSearch })));
    },
  );

  it.effect("does not search stories inside a sealed agent chat", () => {
    const federatedSearch = vi.fn((_request: FederatedRequest) => Effect.succeed({ hits: [] }));

    storyAccess.sealed.mockReturnValue(Effect.succeed(true));

    return Effect.gen(function* () {
      const search = yield* ReintersectSearch;

      const page = yield* search
        .search({ input: { kinds: ["story"], query: "pricing" }, subject: SUBJECT })
        .pipe(
          Effect.provideService(AgentConversationContext, {
            conversationId: "chat-sealed",
            memory: { privateConversation: true, connectedCircle: false },
          } as never),
        );

      expect(page).toEqual({ hasMore: false, results: [] });
      expect(federatedSearch).not.toHaveBeenCalled();
      expect(storyAccess.sealed).toHaveBeenCalledWith({
        organizationId: SUBJECT.orgId,
        conversationId: "chat-sealed",
      });
    }).pipe(Effect.provide(makeLayer({ federatedSearch })));
  });

  it.effect("re-reads story hits from Postgres and drops a story the reader lost", () => {
    const federatedSearch = vi.fn((_request: FederatedRequest) =>
      Effect.succeed({
        hits: [storyHit("doc-1", "story-1", null), storyHit("doc-gone", "story-gone", null)],
      }),
    );
    const storyFindMany = vi.fn((_args: unknown) => Effect.succeed([storyRow("story-1")]));

    return Effect.gen(function* () {
      const search = yield* ReintersectSearch;

      const page = yield* search.search({
        input: { kinds: ["story"], query: "pricing" },
        subject: SUBJECT,
      });

      expect(page.results).toStrictEqual([storyResult("story-1")]);
      expect(storyFindMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { AND: [READABLE_STORIES, { id: { in: ["story-1", "story-gone"] } }] },
        }),
      );
      expect(storyAccess.gatesFor).not.toHaveBeenCalled();
    }).pipe(Effect.provide(makeLayer({ federatedSearch, storyFindMany })));
  });

  it.effect("drops a gated story hit a circle audience can't read", () => {
    const federatedSearch = vi.fn((_request: FederatedRequest) =>
      Effect.succeed({
        hits: [
          storyHit("doc-gated", "story-1", "circle:circle-2"),
          storyHit("doc-open", "story-2", null),
        ],
      }),
    );
    const storyFindMany = vi.fn((_args: unknown) =>
      Effect.succeed([storyRow("story-1"), storyRow("story-2")]),
    );

    storyAccess.gatesFor.mockReturnValue(Effect.succeed(["circle:circle-1"]));

    return Effect.gen(function* () {
      const search = yield* ReintersectSearch;

      const page = yield* search
        .search({ input: { kinds: ["story"], query: "pricing" }, subject: SUBJECT })
        .pipe(Effect.provideService(ToolAudience, circleAudience));

      expect(page.results).toStrictEqual([storyResult("story-2")]);
      expect(storyAccess.gatesFor).toHaveBeenCalledOnce();
      expect(storyAccess.gatesFor).toHaveBeenCalledWith("story-1");
    }).pipe(Effect.provide(makeLayer({ federatedSearch, storyFindMany })));
  });

  it.effect("keeps a gated story hit when the member can read its gate", () => {
    const federatedSearch = vi.fn((_request: FederatedRequest) =>
      Effect.succeed({ hits: [storyHit("doc-gated", "story-1", "member:member-1")] }),
    );
    const storyFindMany = vi.fn((_args: unknown) => Effect.succeed([storyRow("story-1")]));

    storyAccess.gatesFor.mockReturnValue(Effect.succeed(["member:member-1"]));

    return Effect.gen(function* () {
      const search = yield* ReintersectSearch;

      const page = yield* search.search({
        input: { kinds: ["story"], query: "pricing" },
        subject: SUBJECT,
      });

      expect(page.results).toStrictEqual([storyResult("story-1")]);
    }).pipe(Effect.provide(makeLayer({ federatedSearch, storyFindMany })));
  });

  it.effect("shows a shared agent chat only the stories everyone in it can read", () => {
    const federatedSearch = vi.fn((_request: FederatedRequest) =>
      Effect.succeed({
        hits: [storyHit("doc-1", "story-1", null), storyHit("doc-2", "story-2", null)],
      }),
    );
    const storyFindMany = vi.fn((_args: unknown) =>
      Effect.succeed([storyRow("story-1"), storyRow("story-2")]),
    );

    storyAccess.everyReader.mockReturnValue(Effect.succeed(HashSet.make("story-2")));

    return Effect.gen(function* () {
      const search = yield* ReintersectSearch;

      const page = yield* search
        .search({ input: { kinds: ["story"], query: "pricing" }, subject: SUBJECT })
        .pipe(sharedAgentChat("chat-1"));

      expect(storiesFilter(federatedSearch)).toBe('orgId = "org-1" AND gate IS NULL');
      expect(page.results).toStrictEqual([storyResult("story-2")]);
      expect(storyAccess.everyReader).toHaveBeenCalledWith(
        expect.objectContaining({ organizationId: SUBJECT.orgId }),
      );
    }).pipe(Effect.provide(makeLayer({ federatedSearch, storyFindMany })));
  });

  it.effect("checks every chat reader when only the chat's readers are known", () => {
    const federatedSearch = vi.fn((_request: FederatedRequest) =>
      Effect.succeed({ hits: [storyHit("doc-1", "story-1", null)] }),
    );
    const storyFindMany = vi.fn((_args: unknown) => Effect.succeed([storyRow("story-1")]));
    const chatReaders = Option.some({
      conversationId: "chat-1",
      organizationId: SUBJECT.orgId,
      memberIds: ["member-1", "member-2"],
      circleIds: ["circle-1"],
    });

    return Effect.gen(function* () {
      const search = yield* ReintersectSearch;

      const page = yield* search
        .search({ input: { kinds: ["story"], query: "pricing" }, subject: SUBJECT })
        .pipe(Effect.provideService(ChatReaders, chatReaders));

      expect(page.results).toStrictEqual([]);
      expect(storyAccess.everyReader).toHaveBeenCalledWith(
        expect.objectContaining({
          readers: StoryAudience.Gated({ gate: agentChatStoryGate("chat-1") }),
        }),
      );
    }).pipe(Effect.provide(makeLayer({ federatedSearch, storyFindMany })));
  });
});

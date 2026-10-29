import { describe, expect, it } from "@effect/vitest";
import { AgentMemory, MemoryRepositoryAccessAllowAll } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import {
  CurrentUser,
  Integrations,
  PosthogService,
  RedisClientService,
  WorkspaceIntegrations,
} from "@reintersect/effect/services";
import { AppSecretsEncryptionTestLayer } from "@reintersect/effect/test";
import { Effect, Layer, Option } from "effect";
import { beforeEach, vi } from "vitest";
import { loadAgentTurnContext } from "#ai/agentTurnContext";
import { CUSTOM_EMOJI_LEGEND_HEADING } from "#ai/customEmojiContext";
import {
  CIRCLE_BOOKMARKS_HEADING,
  EXECUTION_BRIEF_INSTRUCTION,
  MEMORY_CONVERSATION_SEARCH_LINES,
  MEMORY_EXTRAS_SECTION,
  MEMORY_SECTION,
  RECENT_ACTIVITY_SECTION,
} from "#ai/prompts/index";
import { CodingEnvironmentVariables } from "#services/codingEnvironmentVariables";

const CHAT_ID = "agent-turn-context-conversation";
const SECRET_VALUE = "hunter2-super-secret";
const USER = { memberId: "member-1", orgId: "organization-1", userId: "user-1" };

const flags = vi.hoisted(() => ({ memory: vi.fn(), memoryExtras: vi.fn() }));
const memoryContext = vi.hoisted(() => ({ load: vi.fn() }));
const favourites = vi.hoisted(() => ({ load: vi.fn() }));
const circleBookmarks = vi.hoisted(() => ({ accessible: vi.fn(), executeCircleId: vi.fn() }));
const stories = vi.hoisted(() => ({ findMany: vi.fn() }));

vi.mock("#memory/flag", async (importOriginal) => ({
  ...(await importOriginal<typeof import("#memory/flag")>()),
  memoryEnabled: flags.memory,
}));

vi.mock("#memory/extrasFlag", async (importOriginal) => ({
  ...(await importOriginal<typeof import("#memory/extrasFlag")>()),
  memoryExtrasEnabled: flags.memoryExtras,
}));

beforeEach(() => {
  flags.memory.mockReturnValue(Effect.succeed(true));
  flags.memoryExtras.mockReturnValue(Effect.succeed(true));
  memoryContext.load.mockClear();
  stories.findMany.mockReset();
  stories.findMany.mockReturnValue(Effect.succeed([]));
  favourites.load.mockReturnValue(Effect.succeed({ circles: [], conversations: [], people: [] }));
  circleBookmarks.executeCircleId.mockReturnValue(Effect.succeed(Option.some("team-growth")));
  circleBookmarks.accessible.mockReturnValue(
    Effect.succeed(
      Option.some({
        circle: { id: "team-growth", name: "Growth", slug: "growth" },
        bookmarks: [
          {
            id: "bookmark-1",
            name: "Roadmap",
            href: "https://linear.app/reintersect/roadmap",
            folder: null,
          },
          {
            id: "bookmark-2",
            name: "Funnel",
            href: "https://posthog.com/project/1/funnel",
            folder: "Dashboards",
          },
          {
            id: "bookmark-3",
            name: "Revenue",
            href: "https://stripe.com/dashboard",
            folder: "Dashboards",
          },
        ],
      }),
    ),
  );
});

vi.mock("#services/conversationPrivacy", async () => {
  const { Effect: EffectRuntime } = await import("effect");

  return { loadConversationPrivacy: () => EffectRuntime.succeed(true) };
});

vi.mock("#services/memberFavourites", () => ({ loadMemberFavourites: () => favourites.load() }));

vi.mock("#services/circleBookmarks", () => ({
  loadAccessibleCircleBookmarks: circleBookmarks.accessible,
  loadExecuteCircleId: circleBookmarks.executeCircleId,
}));

vi.mock("#services/memoryContext", async () => {
  const { Effect: EffectRuntime } = await import("effect");

  return {
    EMPTY_MEMORY_CONTEXT: {
      allowedScopes: [],
      connectedCircle: false,
      circleLabels: new Map(),
      participantMemberIds: [],
      profiles: { circles: [], repositories: [] },
      repositories: [],
    },
    loadMemoryContext: (options: unknown) =>
      EffectRuntime.sync(() => memoryContext.load(options)).pipe(
        EffectRuntime.map((overrides) => ({
          allowedScopes: [],
          connectedCircle: false,
          circleLabels: new Map(),
          participantMemberIds: [],
          profiles: {
            circles: [],
            member: { name: "Bruno", summary: `Deploys with ${SECRET_VALUE} on hand.` },
            repositories: [],
          },
          repositories: [],
          today: {
            date: "2026-09-15",
            due: [
              {
                id: "memory-1",
                text: `Bruno St John rotates ${SECRET_VALUE} on 18 September 2026.`,
                date: "2026-09-18",
              },
            ],
            expiring: [],
          },
          ...overrides,
        })),
      ),
  };
});

const listedNames: string[] = [];

const LEDGER_RESOURCES = [
  {
    boundBy: "post",
    externalRef: "linear:issue:REI-42",
    provider: "Linear",
    reason: null,
    resource: {
      authorLogin: null,
      authorName: "Fabia Costa",
      description: "Onboarding drops members on step three.",
      details: { _tag: "linear", kind: "issue", identifier: "REI-42", stateType: "started" },
      goneAt: null,
      state: "In Progress",
      title: "REI-42 Onboarding drop-off",
      url: "https://linear.app/reintersect/issue/REI-42",
    },
  },
];

const testLayer = Layer.mergeAll(
  AppSecretsEncryptionTestLayer,
  Layer.succeed(PosthogService, { isFeatureEnabled: () => Effect.succeed(true) } as never),
  MemoryRepositoryAccessAllowAll,
  Layer.succeed(AgentMemory, {} as never),
  Layer.succeed(RedisClientService, {} as never),
  Layer.succeed(PrismaService, {
    workspaceIntegration: { findUnique: () => Effect.succeed(null) },
    postResource: { findMany: () => Effect.succeed(LEDGER_RESOURCES) },
    postLink: { findMany: () => Effect.succeed([]) },
    story: { findMany: (args: unknown) => stories.findMany(args) },
    memberAgentConversation: { findUnique: () => Effect.succeed(null) },
    member: { findMany: () => Effect.succeed([]) },
    person: { findMany: () => Effect.succeed([]) },
    customEmoji: {
      findMany: () =>
        Effect.succeed([
          {
            id: "emoji-1",
            name: "shipitnow",
            activeName: "shipitnow",
            meaning: "Ready to ship",
            caption: null,
            deletedAt: null,
          },
        ]),
    },
  } as never),
  Layer.succeed(Integrations, { ensureFreshForMember: () => Effect.succeed([]) } as never),
  Layer.succeed(WorkspaceIntegrations, { ensureFreshForOrg: () => Effect.succeed([]) } as never),
  Layer.succeed(CodingEnvironmentVariables, {
    effective: () => Effect.succeed({ sensitiveValues: [SECRET_VALUE] }),
    listNames: (personalAvailable: boolean) =>
      Effect.sync(() => {
        listedNames.push(String(personalAvailable));

        return ["DEPLOY_TOKEN"];
      }),
  } as never),
);

describe("loadAgentTurnContext", () => {
  it.effect("redacts the memory block with the sensitive values when coding is off", () =>
    Effect.gen(function* () {
      listedNames.length = 0;

      const context = yield* loadAgentTurnContext({
        codingEnabled: false,
        chatId: CHAT_ID,
        continuationRepositoryIds: [],
        purpose: "chat",
        user: USER,
      }).pipe(Effect.provideService(CurrentUser, USER));

      expect(context.sensitiveValues).toEqual([SECRET_VALUE]);
      expect(context.promptSuffix).not.toContain(SECRET_VALUE);
      expect(context.promptSuffix).not.toContain("DEPLOY_TOKEN");
      expect(listedNames).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("still lists the environment variable names when coding is on", () =>
    Effect.gen(function* () {
      listedNames.length = 0;

      const context = yield* loadAgentTurnContext({
        codingEnabled: true,
        chatId: CHAT_ID,
        continuationRepositoryIds: [],
        purpose: "chat",
        user: USER,
      }).pipe(Effect.provideService(CurrentUser, USER));

      expect(context.sensitiveValues).toEqual([SECRET_VALUE]);
      expect(context.promptSuffix).toContain("DEPLOY_TOKEN");
      expect(context.promptSuffix).not.toContain(SECRET_VALUE);
      expect(listedNames).toEqual(["true"]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("seeds the memory context with every continuation repository", () =>
    Effect.gen(function* () {
      yield* loadAgentTurnContext({
        codingEnabled: true,
        chatId: CHAT_ID,
        continuationRepositoryIds: ["904812", "551100"],
        purpose: "chat",
        user: USER,
      }).pipe(Effect.provideService(CurrentUser, USER));

      expect(memoryContext.load).toHaveBeenCalledWith(
        expect.objectContaining({ continuationRepositoryIds: ["904812", "551100"] }),
      );
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps the extras unavailable while memory itself is off", () =>
    Effect.gen(function* () {
      flags.memory.mockReturnValue(Effect.succeed(false));

      const context = yield* loadAgentTurnContext({
        codingEnabled: false,
        chatId: CHAT_ID,
        continuationRepositoryIds: [],
        purpose: "chat",
        user: USER,
      }).pipe(Effect.provideService(CurrentUser, USER));

      expect(context.memoryAvailable).toBe(false);
      expect(context.memoryExtrasAvailable).toBe(false);
      expect(context.promptSuffix).not.toContain(MEMORY_SECTION);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("renders the memory section unchanged when the extras are off", () =>
    Effect.gen(function* () {
      flags.memoryExtras.mockReturnValue(Effect.succeed(false));

      const context = yield* loadAgentTurnContext({
        codingEnabled: false,
        chatId: CHAT_ID,
        continuationRepositoryIds: [],
        purpose: "chat",
        user: USER,
      }).pipe(Effect.provideService(CurrentUser, USER));

      expect(context.memoryExtrasAvailable).toBe(false);
      expect(context.promptSuffix).toContain(`${MEMORY_SECTION}\n\n## What you already know`);
      expect(context.promptSuffix).not.toContain(MEMORY_CONVERSATION_SEARCH_LINES);
      expect(context.promptSuffix).not.toContain(MEMORY_EXTRAS_SECTION);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("puts the dated memories after the profiles with the secrets redacted", () =>
    Effect.gen(function* () {
      const context = yield* loadAgentTurnContext({
        codingEnabled: false,
        chatId: CHAT_ID,
        continuationRepositoryIds: [],
        purpose: "chat",
        user: USER,
      }).pipe(Effect.provideService(CurrentUser, USER));

      expect(context.promptSuffix).toContain("</memory_profiles>\n\n## Today");
      expect(context.promptSuffix).toContain("(due 2026-09-18, id memory-1)");
      expect(context.promptSuffix).not.toContain(SECRET_VALUE);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("teaches the conversation search once the extras are on", () =>
    Effect.gen(function* () {
      const context = yield* loadAgentTurnContext({
        codingEnabled: false,
        chatId: CHAT_ID,
        continuationRepositoryIds: [],
        purpose: "chat",
        user: USER,
      }).pipe(Effect.provideService(CurrentUser, USER));

      expect(context.memoryExtrasAvailable).toBe(true);
      expect(context.promptSuffix).toContain(
        `${MEMORY_SECTION}\n\n${MEMORY_CONVERSATION_SEARCH_LINES}`,
      );
      expect(context.promptSuffix).toContain(
        `${MEMORY_CONVERSATION_SEARCH_LINES}\n\n${MEMORY_EXTRAS_SECTION}`,
      );
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("turns the extras off for a conversation in a connected circle", () =>
    Effect.gen(function* () {
      memoryContext.load.mockReturnValueOnce({ connectedCircle: true });

      const context = yield* loadAgentTurnContext({
        codingEnabled: false,
        chatId: CHAT_ID,
        continuationRepositoryIds: [],
        purpose: "chat",
        user: USER,
      }).pipe(Effect.provideService(CurrentUser, USER));

      expect(context.memoryExtrasAvailable).toBe(false);
      expect(context.promptSuffix).toContain(MEMORY_SECTION);
      expect(context.promptSuffix).not.toContain(MEMORY_CONVERSATION_SEARCH_LINES);
      expect(context.promptSuffix).not.toContain(MEMORY_EXTRAS_SECTION);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("hands an execute run the resources bound to the conversation it came from", () =>
    Effect.gen(function* () {
      const context = yield* loadAgentTurnContext({
        codingEnabled: false,
        chatId: CHAT_ID,
        continuationRepositoryIds: [],
        initiatedFromPostId: "post-origin",
        purpose: "execute",
        user: USER,
      }).pipe(Effect.provideService(CurrentUser, USER));

      expect(context.promptSuffix).toContain("## Execution brief");
      expect(context.promptSuffix).toContain("This one holds 1 connected item.");
      expect(context.promptSuffix).toContain(
        '- issue "REI-42 Onboarding drop-off" (Linear, linked, In Progress, by Fabia Costa) https://linear.app/reintersect/issue/REI-42',
      );
      expect(context.promptSuffix).toContain(EXECUTION_BRIEF_INSTRUCTION);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("lists the stories this chat belongs to between the bookmarks and the favorites", () =>
    Effect.gen(function* () {
      favourites.load.mockReturnValue(
        Effect.succeed({ circles: ["Growth"], conversations: [], people: [] }),
      );
      stories.findMany.mockReturnValue(
        Effect.succeed([
          {
            id: "story-onboarding",
            emoji: "🧭",
            title: "Onboarding drop-off",
            phase: "doing",
            waitingOnMemberIds: [],
            waitingOnLabel: null,
            whereStands: "Fabia is testing the new step three.",
          },
        ]),
      );

      const context = yield* loadAgentTurnContext({
        codingEnabled: false,
        chatId: CHAT_ID,
        continuationRepositoryIds: [],
        purpose: "chat",
        user: USER,
      }).pipe(Effect.provideService(CurrentUser, USER));

      expect(context.promptSuffix).toContain(
        "## Stories\n\nThe stories this chat belongs to, most recently active first,",
      );
      expect(context.promptSuffix).toContain(
        "- 🧭 Onboarding drop-off: Doing. Fabia is testing the new step three. (id story-onboarding, ",
      );
      expect(context.promptSuffix.indexOf("## Stories")).toBeLessThan(
        context.promptSuffix.indexOf("## Favorites"),
      );
      expect(JSON.stringify(stories.findMany.mock.calls[0]?.[0])).toContain(
        `"agentConversationId":"${CHAT_ID}"`,
      );
      expect(stories.findMany.mock.calls[0]?.[0]).toMatchObject({ take: 3 });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("leaves the stories out when the chat belongs to none", () =>
    Effect.gen(function* () {
      const context = yield* loadAgentTurnContext({
        codingEnabled: false,
        chatId: CHAT_ID,
        continuationRepositoryIds: [],
        purpose: "chat",
        user: USER,
      }).pipe(Effect.provideService(CurrentUser, USER));

      expect(context.promptSuffix).not.toContain("## Stories");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("leaves a chat conversation without an execution brief", () =>
    Effect.gen(function* () {
      const context = yield* loadAgentTurnContext({
        codingEnabled: false,
        chatId: CHAT_ID,
        continuationRepositoryIds: [],
        initiatedFromPostId: "post-origin",
        purpose: "chat",
        user: USER,
      }).pipe(Effect.provideService(CurrentUser, USER));

      expect(context.promptSuffix).not.toContain("## Execution brief");
      expect(context.promptSuffix).not.toContain(EXECUTION_BRIEF_INSTRUCTION);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("puts the circle bookmarks between the execution brief and the favorites", () =>
    Effect.gen(function* () {
      favourites.load.mockReturnValue(
        Effect.succeed({ circles: ["Growth"], conversations: [], people: [] }),
      );

      const context = yield* loadAgentTurnContext({
        codingEnabled: false,
        chatId: CHAT_ID,
        continuationRepositoryIds: [],
        initiatedFromPostId: "post-origin",
        purpose: "execute",
        user: USER,
      }).pipe(Effect.provideService(CurrentUser, USER));

      const brief = context.promptSuffix.indexOf(EXECUTION_BRIEF_INSTRUCTION);
      const bookmarks = context.promptSuffix.indexOf(CIRCLE_BOOKMARKS_HEADING);
      const favorites = context.promptSuffix.indexOf("## Favorites");

      expect(circleBookmarks.executeCircleId).toHaveBeenCalledWith("post-origin");
      expect(circleBookmarks.accessible).toHaveBeenCalledWith("team-growth");
      expect(context.promptSuffix).toContain(
        `${EXECUTION_BRIEF_INSTRUCTION}\n\n${CIRCLE_BOOKMARKS_HEADING}\n\nGrowth keeps these bookmarks`,
      );
      expect(context.promptSuffix).toContain(
        [
          "- Roadmap: https://linear.app/reintersect/roadmap",
          "- Dashboards",
          "  - Funnel: https://posthog.com/project/1/funnel",
          "  - Revenue: https://stripe.com/dashboard\n\n## Favorites",
        ].join("\n"),
      );
      expect(brief).toBeLessThan(bookmarks);
      expect(bookmarks).toBeLessThan(favorites);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("leaves a private conversation without circle bookmarks", () =>
    Effect.gen(function* () {
      circleBookmarks.executeCircleId.mockClear();

      const context = yield* loadAgentTurnContext({
        codingEnabled: false,
        chatId: CHAT_ID,
        continuationRepositoryIds: [],
        initiatedFromPostId: "post-origin",
        purpose: "chat",
        user: USER,
      }).pipe(Effect.provideService(CurrentUser, USER));

      expect(context.promptSuffix).not.toContain(CIRCLE_BOOKMARKS_HEADING);
      expect(circleBookmarks.executeCircleId).not.toHaveBeenCalled();
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("renders nothing for an execute run whose circle keeps no bookmarks", () =>
    Effect.gen(function* () {
      circleBookmarks.accessible.mockReturnValue(
        Effect.succeed(
          Option.some({
            circle: { id: "team-growth", name: "Growth", slug: "growth" },
            bookmarks: [],
          }),
        ),
      );

      const context = yield* loadAgentTurnContext({
        codingEnabled: false,
        chatId: CHAT_ID,
        continuationRepositoryIds: [],
        initiatedFromPostId: "post-origin",
        purpose: "execute",
        user: USER,
      }).pipe(Effect.provideService(CurrentUser, USER));

      expect(context.promptSuffix).toContain(EXECUTION_BRIEF_INSTRUCTION);
      expect(context.promptSuffix).not.toContain(CIRCLE_BOOKMARKS_HEADING);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("appends the custom emoji legend for the loaded messages before recent activity", () =>
    Effect.gen(function* () {
      const context = yield* loadAgentTurnContext({
        codingEnabled: false,
        chatId: CHAT_ID,
        continuationRepositoryIds: [],
        contextMessages: [{ role: "user", content: "Ready? :shipitnow:" }],
        purpose: "chat",
        user: USER,
      }).pipe(Effect.provideService(CurrentUser, USER));

      expect(context.promptSuffix).toContain(
        `${CUSTOM_EMOJI_LEGEND_HEADING}\n:shipitnow: - Ready to ship (custom emoji)\n\n${RECENT_ACTIVITY_SECTION}`,
      );
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("leaves the legend out without loaded messages", () =>
    Effect.gen(function* () {
      const context = yield* loadAgentTurnContext({
        codingEnabled: false,
        chatId: CHAT_ID,
        continuationRepositoryIds: [],
        purpose: "chat",
        user: USER,
      }).pipe(Effect.provideService(CurrentUser, USER));

      expect(context.promptSuffix).not.toContain(CUSTOM_EMOJI_LEGEND_HEADING);
    }).pipe(Effect.provide(testLayer)),
  );
});

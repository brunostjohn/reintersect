import type { ConnectorMemoryEvent, GranolaNotePointer } from "@reintersect/effect/schema";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory, MemoryRepositoryAccessAllowAll } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { getConversationPermalink } from "@reintersect/effect/schema";
import {
  AiObservabilityDisabled,
  GranolaClient,
  RedisKeyValueStoreLayer,
} from "@reintersect/effect/services";
import {
  AppSecretsEncryptionTestLayer,
  MeilisearchTestLayer,
  PosthogTest,
  RedisTestLayer,
} from "@reintersect/effect/test";
import { appUrl } from "@reintersect/effect/utils";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  emptyContent,
  FRENS_TEAM_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Effect, Layer, Logger, Option, Redacted, TestClock } from "effect";
import { vi } from "vitest";
import { ExtractConnectorMemories } from "#jobs/extractConnectorMemories";
import { ConnectorSchedulerLive } from "#memory/connectorScheduler";
import { MemoryScheduling } from "#memory/scheduling";
import { GithubCoding } from "#services/githubCoding";
import { SearchSyncScheduler } from "#services/searchSync";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import {
  linearIssueEvent as issueEvent,
  githubPullRequestEvent as pullRequestEvent,
} from "#testFixtures/connectorEvents";
import { TypeSafeUnconfiguredTestLayer } from "#testFixtures/typeSafe";

const EXTRACTED_AT = new Date("2026-09-17T09:00:00.000Z");
const REPOSITORY_ID = "123456789";
const LINEAR_TEAM_ID = "linear-team-platform";
const CONNECTOR_MODEL = "openai/gpt-6-luna:floor";
const REPOSITORY_MEMORY = "Reintersect caps the memory extraction window at 60000 characters.";
const CIRCLE_MEMORY = "Reintersect links one Linear team to one circle.";
const WORKSPACE_MEMORY = "Reintersect links one Linear team to the whole workspace.";
const BOUND_POST_ID = "connector-job-bound-post";
const LINKED_POST_ID = "connector-job-linked-post";
const GRANOLA_FOLDER_ID = "fol_1";
const GRANOLA_MEETING_REF = "granola:meeting:not_1:2026-09-16";

interface CapturedLog {
  level: string;
  message: unknown;
}

const captureLogs = (logs: CapturedLog[]) =>
  Logger.replace(
    Logger.defaultLogger,
    Logger.make(({ logLevel, message }) => {
      logs.push({ level: logLevel.label, message });
    }),
  );

vi.mock("#memory/model", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#memory/model")>();
  const { Effect: EffectRuntime } = await import("effect");

  const openRouterCall = {
    call: "initial" as const,
    route: "openrouter" as const,
    provider: "OpenRouter" as const,
    model: "test-memory-model",
    promptVersion: "test-prompt",
    reasoningEffort: "low" as const,
    usage: {
      inputTokens: 0,
      outputTokens: 0,
      reasoningTokens: 0,
      cacheReadInputTokens: 0,
      cacheCreationInputTokens: 0,
      cacheReportingExclusive: false,
    },
    costUsd: null,
    durationMs: 0,
    fallbackReason: undefined,
  };

  const memory = (text: string, scope: unknown, messageHandle: string) => ({
    text,
    kind: "knowledge",
    scope,
    aboutMember: null,
    validUntil: null,
    operation: "add",
    supersedes: null,
    sources: [{ messageHandle, quote: null }],
    salience: "detail",
    entities: [],
    relations: [],
  });

  interface MockModelInput {
    circles: ReadonlyArray<unknown>;
    repositories: ReadonlyArray<unknown>;
    newMessages: ReadonlyArray<{ context: boolean; handle: string }>;
  }

  const extracted = (modelInput: MockModelInput) => {
    const cited = modelInput.newMessages.filter(({ context }) => !context).at(-1)?.handle ?? "s1";

    if (modelInput.repositories.length > 0) {
      return memory(
        "Reintersect caps the memory extraction window at 60000 characters.",
        { kind: "repository", repositoryHandle: "r1" },
        cited,
      );
    }

    if (modelInput.circles.length > 0) {
      return memory(
        "Reintersect links one Linear team to one circle.",
        { kind: "circle", circleHandle: "c1" },
        cited,
      );
    }

    return memory(
      "Reintersect links one Linear team to the whole workspace.",
      { kind: "workspace" },
      cited,
    );
  };

  return {
    ...actual,
    extractMemories: ({
      modelInput,
      route,
    }: {
      modelInput: MockModelInput;
      route: { readonly model?: string };
    }) =>
      EffectRuntime.sync(() => ({
        ...openRouterCall,
        model: route.model ?? openRouterCall.model,
        wire: { memories: [extracted(modelInput)], clarifications: [] },
      })),
    repairMemoryExtraction: () =>
      EffectRuntime.sync(() => ({ ...openRouterCall, wire: { memories: [], clarifications: [] } })),
  };
});

vi.mock("#memory/granolaNote", async () => {
  const { Effect: EffectRuntime, Option: OptionRuntime } = await import("effect");

  const meeting = {
    provider: "granola",
    externalRef: "granola:meeting:not_1:2026-09-16",
    eventId: "evt_1",
    action: "generated",
    title: "Weekly sync",
    body: "The memory extras ship on Friday.",
    comments: [],
    author: { name: "Fabia Becaus", email: "fabia@reintersect.com" },
    url: "https://notes.granola.ai/d/not_1",
    createdAt: "2026-09-16T10:00:00.000Z",
    updatedAt: "2026-09-16T11:00:00.000Z",
    reintersectLinks: [],
    granola: { folderIds: ["fol_1"] },
  };

  return { hydrateGranolaPointer: () => EffectRuntime.succeed(OptionRuntime.some(meeting)) };
});

const syncedMemoryIds: Array<string> = [];

const StubsLayer = Layer.mergeAll(
  TypeSafeUnconfiguredTestLayer,
  Layer.succeed(SearchSyncScheduler, {
    scheduleAgentConversationMessagesSync: () => Effect.void,
    scheduleAssetSync: () => Effect.void,
    scheduleCallTranscriptSync: () => Effect.void,
    schedulePostSync: () => Effect.void,
    schedulePostDecisionSync: () => Effect.void,
    scheduleLinkSync: () => Effect.void,
    scheduleMemorySync: (memoryId: string) =>
      Effect.sync(() => {
        syncedMemoryIds.push(memoryId);
      }),
    scheduleMemoriesSync: (memoryIds) =>
      Effect.sync(() => {
        syncedMemoryIds.push(...memoryIds);
      }),
  }),
  Layer.succeed(MemoryScheduling, {
    scheduleConversationExtraction: () => Effect.void,
    rescheduleConversationExtraction: () => Effect.void,
    scheduleProfileRefresh: () => Effect.void,
    scheduleDeferredProfileRefresh: () => Effect.void,
    scheduleDecisionMirror: () => Effect.void,
    schedulePostExtraction: () => Effect.void,
    scheduleBackfill: () => Effect.void,
    scheduleMemoryClarification: () => Effect.void,
    scheduleMemoryReinforcement: () => Effect.void,
    scheduleCodingSessionExtraction: () => Effect.void,
    scheduleIngestedCodingSessionExtraction: () => Effect.void,
    scheduleDerivedPostLinks: () => Effect.void,
    scheduleCallExtraction: () => Effect.void,
    scheduleCallMirror: () => Effect.void,
    scheduleChatImportMemory: () => Effect.void,
  }),
  Layer.succeed(GithubCoding, {
    sandboxCredential: () => Effect.succeedNone,
  } as never),
  MemoryRepositoryAccessAllowAll,
  AiObservabilityDisabled,
  OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
    Layer.provide(FetchHttpClient.layer),
  ),
  GranolaClient.Default.pipe(Layer.provide(FetchHttpClient.layer)),
);

const testLayer = AgentMemory.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(
    Layer.mergeAll(
      createAllDbsLayer({ seed: true }),
      MeilisearchTestLayer,
      AppSecretsEncryptionTestLayer,
      RedisTestLayer,
      RedisKeyValueStoreLayer.pipe(Layer.provide(RedisTestLayer)),
      ConnectorSchedulerLive.pipe(Layer.provideMerge(BackgroundJobsTestLayer)),
      StubsLayer,
    ),
  ),
);

const closedPullRequestEvent: ConnectorMemoryEvent = {
  ...pullRequestEvent,
  eventId: "closed",
  action: "closed",
};

const COMMENT_LINK = getConversationPermalink({
  origin: appUrl,
  postId: LINKED_POST_ID,
  teamSlug: "all-hands",
});

const commentedPullRequestEvent: ConnectorMemoryEvent = {
  ...pullRequestEvent,
  eventId: "comment:555",
  action: "commented",
  comments: [
    {
      author: { login: "fabia" },
      body: `The window cap is settled in ${COMMENT_LINK}`,
      createdAt: "2026-09-16T14:00:00.000Z",
    },
  ],
  reintersectLinks: [COMMENT_LINK],
};

const botComment = {
  author: { login: "graphite-app[bot]" },
  body: "This stack of pull requests is managed by Graphite.",
  createdAt: "2026-09-16T14:30:00.000Z",
  bot: true,
  botName: "graphite-app",
};

const humanComment = {
  author: { login: "fabia" },
  body: "The window cap holds on the biggest circle we have.",
  createdAt: "2026-09-16T14:45:00.000Z",
};

const botCommentEvent: ConnectorMemoryEvent = {
  ...commentedPullRequestEvent,
  eventId: "comment:556",
  comments: [botComment],
  reintersectLinks: [],
};

const mixedCommentEvent: ConnectorMemoryEvent = {
  ...botCommentEvent,
  eventId: "comment:557",
  comments: [botComment, humanComment],
};

const blankCommentEvent: ConnectorMemoryEvent = {
  ...botCommentEvent,
  eventId: "comment:558",
  comments: [{ ...humanComment, body: "   " }],
};

const appOpenedEvent: ConnectorMemoryEvent = {
  ...pullRequestEvent,
  eventId: "opened",
  action: "opened",
  bot: true,
};

const humanEdit = {
  author: { login: "fabia" },
  body: "The window cap now covers inline review comments too.",
  createdAt: "2026-09-16T15:00:00.000Z",
  id: "edit:2026-09-16T15:00:00.000Z",
};

const editedPullRequestEvent: ConnectorMemoryEvent = {
  ...pullRequestEvent,
  eventId: "edited:2026-09-16T15:00:00.000Z",
  action: "updated",
  comments: [humanEdit],
};

const writeBackJobs = Effect.fn("test.writeBackJobs")(function* () {
  const scheduled = yield* BackgroundJobsTest;

  const jobs = yield* scheduled.getScheduledJobs;

  return jobs.filter(({ jobId }) => jobId === "write-back-connector-context");
});

const notePointer: GranolaNotePointer = {
  _tag: "granolaNotePointer",
  externalRef: GRANOLA_MEETING_REF,
  eventId: "evt_1",
  noteId: "not_1",
  eventType: "note.generated",
};

const seedWorkspaceIntegration = Effect.fn("test.seedWorkspaceIntegration")(function* (
  provider: "Github" | "Linear",
) {
  const db = yield* PrismaService;

  yield* db.workspaceIntegration.create({
    data: {
      id: `connector-job-${provider}-integration`,
      organizationId: REINTERSECT_ORG_ID,
      provider,
      installedByMemberId: BRUNO_MEMBER_ID,
    },
  });
});

interface SeedCircleLinkOptions {
  readonly externalId: string;
  readonly id: string;
  readonly provider: "Github" | "Granola" | "Linear";
  readonly teamId: string;
}

const seedCircleLink = Effect.fn("test.seedCircleLink")(function* (options: SeedCircleLinkOptions) {
  const db = yield* PrismaService;

  yield* db.workspaceIntegrationCircleLink.create({
    data: {
      id: options.id,
      organizationId: REINTERSECT_ORG_ID,
      provider: options.provider,
      externalId: options.externalId,
      externalName: options.externalId,
      teamId: options.teamId,
    },
  });
});

interface SeedWorkspaceLinkOptions {
  readonly externalId: string;
  readonly id: string;
  readonly provider: "Github" | "Granola" | "Linear";
}

const seedWorkspaceLink = Effect.fn("test.seedWorkspaceLink")(function* (
  options: SeedWorkspaceLinkOptions,
) {
  const db = yield* PrismaService;

  yield* db.workspaceIntegrationWorkspaceLink.create({
    data: {
      id: options.id,
      organizationId: REINTERSECT_ORG_ID,
      provider: options.provider,
      externalId: options.externalId,
      externalName: options.externalId,
    },
  });
});

const seedBoundResource = Effect.fn("test.seedBoundResource")(function* () {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.create({
    data: {
      id: BOUND_POST_ID,
      teamId: ALL_HANDS_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      title: emptyContent,
      content: emptyContent,
    },
  });
  yield* db.connectorResource.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      provider: "Github",
      externalRef: pullRequestEvent.externalRef,
      url: pullRequestEvent.url,
      title: "Pull request reintersect/reintersect#12",
      description: "",
      state: "open",
      details: { _tag: "github", repositoryFullName: "reintersect/reintersect", number: 12 },
    },
  });
  yield* db.postResource.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      postId: BOUND_POST_ID,
      provider: "Github",
      externalRef: pullRequestEvent.externalRef,
      boundBy: "post",
    },
  });
});

const seedLinkedPost = Effect.fn("test.seedLinkedPost")(function* () {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.create({
    data: {
      id: LINKED_POST_ID,
      teamId: ALL_HANDS_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      title: emptyContent,
      content: emptyContent,
    },
  });
});

const runIssueEvent = ExtractConnectorMemories.run(
  { organizationId: REINTERSECT_ORG_ID, event: issueEvent },
  Option.none(),
);

const runPullRequestEvent = ExtractConnectorMemories.run(
  { organizationId: REINTERSECT_ORG_ID, event: pullRequestEvent },
  Option.none(),
);

describe("ExtractConnectorMemories", () => {
  it.effect(
    "routes a GitHub pull request into its repository and bills the installing member",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        yield* TestClock.setTime(EXTRACTED_AT);
        yield* seedWorkspaceIntegration("Github");
        yield* runPullRequestEvent;

        const memories = yield* db.agentMemory.findMany({
          where: { text: REPOSITORY_MEMORY },
          include: { provenance: true },
        });
        const extracted = (yield* posthog.getCapturedEvents).find(
          ({ event }) => event === "agent_memory_extracted",
        );

        const record = yield* db.connectorResource.findUniqueOrThrow({
          where: {
            organizationId_externalRef: {
              organizationId: REINTERSECT_ORG_ID,
              externalRef: "github:pr:reintersect/reintersect#12",
            },
          },
          select: { id: true },
        });

        expect(memories).toHaveLength(1);
        expect(memories[0]).toMatchObject({
          scopeKind: "repository",
          repositoryId: REPOSITORY_ID,
        });
        expect(memories[0]?.provenance).toEqual([
          expect.objectContaining({
            sourceKind: "connector",
            sourceKey: "connector:github:pr:reintersect/reintersect#12:merged",
            externalRef: "github:pr:reintersect/reintersect#12",
            externalUrl: "https://github.com/reintersect/reintersect/pull/12",
            connectorResourceId: record.id,
          }),
        ]);
        expect(extracted?.properties).toMatchObject({
          source_kind: "connector",
          trigger: "connector",
          mode: "work",
          model_id: CONNECTOR_MODEL,
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "extracts a Linear issue once and mirrors it into every circle linked to its team",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        yield* TestClock.setTime(EXTRACTED_AT);
        yield* seedWorkspaceIntegration("Linear");
        yield* seedCircleLink({
          externalId: LINEAR_TEAM_ID,
          id: "connector-job-link",
          provider: "Linear",
          teamId: ALL_HANDS_TEAM_ID,
        });
        yield* seedCircleLink({
          externalId: LINEAR_TEAM_ID,
          id: "connector-job-link-frens",
          provider: "Linear",
          teamId: FRENS_TEAM_ID,
        });
        yield* runIssueEvent;

        const memories = yield* db.agentMemory.findMany({
          where: { text: CIRCLE_MEMORY },
          include: { provenance: true },
          orderBy: { teamId: "asc" },
        });
        const extracted = (yield* posthog.getCapturedEvents).filter(
          ({ event }) => event === "agent_memory_extracted",
        );

        expect(memories.map(({ teamId }) => teamId)).toStrictEqual(
          [ALL_HANDS_TEAM_ID, FRENS_TEAM_ID].sort(),
        );
        expect(new Set(memories.map(({ contentHash }) => contentHash)).size).toBe(1);
        expect(
          memories.flatMap(({ provenance }) => provenance.map(({ sourceKey }) => sourceKey)),
        ).toStrictEqual([
          "connector:linear:issue:ABC-123:created",
          "connector:linear:issue:ABC-123:created",
        ]);
        expect(extracted).toHaveLength(1);

        yield* runIssueEvent;

        const replayed = yield* db.agentMemory.findMany({ where: { text: CIRCLE_MEMORY } });

        expect(replayed).toHaveLength(2);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "mirrors a Linear issue into the workspace when its team is linked for everyone",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(EXTRACTED_AT);
        yield* seedCircleLink({
          externalId: LINEAR_TEAM_ID,
          id: "connector-job-link",
          provider: "Linear",
          teamId: ALL_HANDS_TEAM_ID,
        });
        yield* seedWorkspaceLink({
          externalId: LINEAR_TEAM_ID,
          id: "connector-job-workspace-link",
          provider: "Linear",
        });
        yield* runIssueEvent;

        const memories = yield* db.agentMemory.findMany({ where: { text: CIRCLE_MEMORY } });

        expect(memories.map(({ scopeKind }) => scopeKind).sort()).toStrictEqual([
          "circle",
          "workspace",
        ]);
        expect(memories.find(({ scopeKind }) => scopeKind === "circle")?.teamId).toBe(
          ALL_HANDS_TEAM_ID,
        );
        expect(new Set(memories.map(({ contentHash }) => contentHash)).size).toBe(1);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "routes a Linear issue into workspace scope when only the workspace links its team",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(EXTRACTED_AT);
        yield* seedWorkspaceLink({
          externalId: LINEAR_TEAM_ID,
          id: "connector-job-workspace-link",
          provider: "Linear",
        });
        yield* runIssueEvent;

        const workspaceMemories = yield* db.agentMemory.findMany({
          where: { text: WORKSPACE_MEMORY },
        });
        const circleMemories = yield* db.agentMemory.findMany({ where: { text: CIRCLE_MEMORY } });

        expect(workspaceMemories).toHaveLength(1);
        expect(workspaceMemories[0]).toMatchObject({ scopeKind: "workspace", teamId: null });
        expect(circleMemories).toHaveLength(0);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "mirrors a pull request into the circle and the workspace its repository is linked to",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(EXTRACTED_AT);
        yield* seedWorkspaceIntegration("Github");
        yield* seedCircleLink({
          externalId: REPOSITORY_ID,
          id: "connector-job-repository-circle-link",
          provider: "Github",
          teamId: ALL_HANDS_TEAM_ID,
        });
        yield* seedWorkspaceLink({
          externalId: REPOSITORY_ID,
          id: "connector-job-repository-workspace-link",
          provider: "Github",
        });
        yield* runPullRequestEvent;

        const memories = yield* db.agentMemory.findMany({ where: { text: REPOSITORY_MEMORY } });

        expect(memories.map(({ scopeKind }) => scopeKind).sort()).toStrictEqual([
          "circle",
          "repository",
          "workspace",
        ]);
        expect(memories.find(({ scopeKind }) => scopeKind === "circle")?.teamId).toBe(
          ALL_HANDS_TEAM_ID,
        );
        expect(memories.find(({ scopeKind }) => scopeKind === "repository")?.repositoryId).toBe(
          REPOSITORY_ID,
        );
        expect(new Set(memories.map(({ contentHash }) => contentHash)).size).toBe(1);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "writes nothing for a Linear team neither a circle nor the workspace is linked to",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const logs: CapturedLog[] = [];

        yield* TestClock.setTime(EXTRACTED_AT);
        yield* runIssueEvent.pipe(Effect.provide(captureLogs(logs)));

        const memories = yield* db.agentMemory.findMany({ where: { text: CIRCLE_MEMORY } });

        expect(memories).toHaveLength(0);
        expect(logs.map(({ message }) => String(message)).join("\n")).toContain(
          "Skipped a connector event with no memory scope",
        );
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "syncs the state of a closed pull request without extracting it",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        yield* TestClock.setTime(EXTRACTED_AT);
        yield* seedWorkspaceIntegration("Github");
        yield* seedBoundResource();
        yield* ExtractConnectorMemories.run(
          { organizationId: REINTERSECT_ORG_ID, event: closedPullRequestEvent },
          Option.none(),
        );

        const resources = yield* db.connectorResource.findMany({
          where: { externalRef: closedPullRequestEvent.externalRef },
        });
        const memories = yield* db.agentMemory.findMany({ where: { text: REPOSITORY_MEMORY } });
        const extracted = (yield* posthog.getCapturedEvents).filter(
          ({ event }) => event === "agent_memory_extracted",
        );

        expect(resources).toMatchObject([{ state: "closed", title: pullRequestEvent.title }]);
        expect(memories).toHaveLength(0);
        expect(extracted).toHaveLength(0);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "extracts a comment on a pull request and binds the post its link names",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(EXTRACTED_AT);
        yield* seedWorkspaceIntegration("Github");
        yield* seedBoundResource();
        yield* seedLinkedPost();
        yield* ExtractConnectorMemories.run(
          { organizationId: REINTERSECT_ORG_ID, event: commentedPullRequestEvent },
          Option.none(),
        );

        const resources = yield* db.postResource.findMany({
          where: { externalRef: pullRequestEvent.externalRef },
          orderBy: { postId: "asc" },
        });
        const memories = yield* db.agentMemory.findMany({
          where: { text: REPOSITORY_MEMORY },
          include: { provenance: true },
        });

        expect(resources).toMatchObject([
          { postId: BOUND_POST_ID, boundBy: "post", provider: "Github" },
          { postId: LINKED_POST_ID, boundBy: "tool", provider: "Github" },
        ]);
        expect(
          yield* db.connectorResource.findMany({
            where: { externalRef: pullRequestEvent.externalRef },
          }),
        ).toMatchObject([
          { state: "open", title: pullRequestEvent.title, url: pullRequestEvent.url },
        ]);
        expect(memories).toHaveLength(1);
        expect(memories[0]).toMatchObject({ scopeKind: "repository", repositoryId: REPOSITORY_ID });
        expect(memories[0]?.provenance).toEqual([
          expect.objectContaining({
            sourceKind: "connector",
            sourceKey: "connector:github:pr:reintersect/reintersect#12:comment:555",
            connectorResourceId: expect.any(String),
          }),
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "schedules the write-back with the extracted memories behind the event deduplication id",
    () =>
      Effect.gen(function* () {
        const scheduled = yield* BackgroundJobsTest;

        yield* TestClock.setTime(EXTRACTED_AT);
        yield* seedWorkspaceIntegration("Github");
        yield* runPullRequestEvent;

        const jobs = yield* scheduled.getScheduledJobs;
        const writeBack = jobs.find(({ jobId }) => jobId === "write-back-connector-context");

        expect(writeBack?.payload).toMatchObject({
          organizationId: REINTERSECT_ORG_ID,
          trigger: { _tag: "providerEvent", event: { externalRef: pullRequestEvent.externalRef } },
          memoryIds: [expect.any(String)],
        });
        expect(writeBack?.options).toMatchObject({
          attempts: 3,
          backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
          deduplication: { id: "write-back:github:pr:reintersect/reintersect#12:merged" },
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "hydrates a Granola pointer into its linked circle and the folder linked for everyone",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(EXTRACTED_AT);
        yield* seedCircleLink({
          externalId: GRANOLA_FOLDER_ID,
          id: "connector-job-granola-link",
          provider: "Granola",
          teamId: ALL_HANDS_TEAM_ID,
        });
        yield* seedWorkspaceLink({
          externalId: "workspace",
          id: "connector-job-granola-workspace-link",
          provider: "Granola",
        });
        yield* ExtractConnectorMemories.run(
          { organizationId: REINTERSECT_ORG_ID, event: notePointer },
          Option.none(),
        );

        const memories = yield* db.agentMemory.findMany({
          where: { text: CIRCLE_MEMORY },
          include: { provenance: true },
        });
        const circle = memories.find(({ scopeKind }) => scopeKind === "circle");

        expect(memories.map(({ scopeKind }) => scopeKind).sort()).toStrictEqual([
          "circle",
          "workspace",
        ]);
        expect(circle?.teamId).toBe(ALL_HANDS_TEAM_ID);
        expect(circle?.provenance).toEqual([
          expect.objectContaining({
            sourceKind: "connector",
            externalRef: GRANOLA_MEETING_REF,
            externalUrl: "https://notes.granola.ai/d/not_1",
          }),
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "refreshes the resource but extracts nothing when the same revision arrives again",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        syncedMemoryIds.length = 0;

        yield* TestClock.setTime(EXTRACTED_AT);
        yield* seedWorkspaceIntegration("Github");
        yield* runPullRequestEvent;

        const firstMemories = yield* db.agentMemory.count({ where: { text: REPOSITORY_MEMORY } });
        const firstProvenance = yield* db.agentMemoryProvenance.count({
          where: { externalRef: pullRequestEvent.externalRef },
        });
        const firstExtractions = (yield* posthog.getCapturedEvents).filter(
          ({ event }) => event === "agent_memory_extracted",
        ).length;
        const firstSynced = syncedMemoryIds.length;

        yield* db.connectorResource.update({
          where: {
            organizationId_externalRef: {
              organizationId: REINTERSECT_ORG_ID,
              externalRef: pullRequestEvent.externalRef,
            },
          },
          data: { title: "Stale title" },
        });
        yield* runPullRequestEvent;

        const resources = yield* db.connectorResource.findMany({
          where: { externalRef: pullRequestEvent.externalRef },
          select: { title: true },
        });

        expect(firstMemories).toBe(1);
        expect(firstSynced).toBe(1);
        expect(resources).toHaveLength(1);
        expect(resources[0]?.title).toBe(pullRequestEvent.title);
        expect(yield* db.agentMemory.count({ where: { text: REPOSITORY_MEMORY } })).toBe(
          firstMemories,
        );
        expect(
          yield* db.agentMemoryProvenance.count({
            where: { externalRef: pullRequestEvent.externalRef },
          }),
        ).toBe(firstProvenance);
        expect(
          (yield* posthog.getCapturedEvents).filter(
            ({ event }) => event === "agent_memory_extracted",
          ),
        ).toHaveLength(firstExtractions);
        expect(syncedMemoryIds).toHaveLength(firstSynced);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "skips a pull request comment a bot or app wrote without extracting or writing back",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const logs: CapturedLog[] = [];

        yield* TestClock.setTime(EXTRACTED_AT);
        yield* seedWorkspaceIntegration("Github");
        yield* ExtractConnectorMemories.run(
          { organizationId: REINTERSECT_ORG_ID, event: botCommentEvent },
          Option.none(),
        ).pipe(Effect.provide(captureLogs(logs)));

        const extracted = (yield* posthog.getCapturedEvents).filter(
          ({ event }) => event === "agent_memory_extracted",
        );

        expect(
          yield* db.connectorResource.findMany({
            where: { externalRef: pullRequestEvent.externalRef },
          }),
        ).toMatchObject([{ title: pullRequestEvent.title }]);
        expect(yield* db.agentMemory.count({ where: { text: REPOSITORY_MEMORY } })).toBe(0);
        expect(extracted).toHaveLength(0);
        expect(yield* writeBackJobs()).toHaveLength(0);
        expect(logs.map(({ message }) => String(message)).join("\n")).toContain(
          "Skipped a connector event written by a bot or app",
        );
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "extracts a comment event a person took part in beside a bot",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(EXTRACTED_AT);
        yield* seedWorkspaceIntegration("Github");
        yield* ExtractConnectorMemories.run(
          { organizationId: REINTERSECT_ORG_ID, event: mixedCommentEvent },
          Option.none(),
        );

        const memories = yield* db.agentMemory.findMany({
          where: { text: REPOSITORY_MEMORY },
          include: { provenance: true },
        });

        expect(memories).toHaveLength(1);
        expect(memories[0]?.provenance).toEqual([
          expect.objectContaining({
            sourceKey: "connector:github:pr:reintersect/reintersect#12:comment:557",
          }),
        ]);
        expect(yield* writeBackJobs()).toHaveLength(1);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "does nothing for a comment event whose only text is the background description",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        yield* TestClock.setTime(EXTRACTED_AT);
        yield* seedWorkspaceIntegration("Github");
        yield* ExtractConnectorMemories.run(
          { organizationId: REINTERSECT_ORG_ID, event: blankCommentEvent },
          Option.none(),
        );

        const extracted = (yield* posthog.getCapturedEvents).filter(
          ({ event }) => event === "agent_memory_extracted",
        );

        expect(yield* db.agentMemory.count({ where: { text: REPOSITORY_MEMORY } })).toBe(0);
        expect(extracted).toHaveLength(0);
        expect(yield* writeBackJobs()).toHaveLength(0);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "syncs and writes back a pull request an app opened without extracting its description",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const logs: CapturedLog[] = [];

        yield* TestClock.setTime(EXTRACTED_AT);
        yield* seedWorkspaceIntegration("Github");
        yield* ExtractConnectorMemories.run(
          { organizationId: REINTERSECT_ORG_ID, event: appOpenedEvent },
          Option.none(),
        ).pipe(Effect.provide(captureLogs(logs)));

        const extracted = (yield* posthog.getCapturedEvents).filter(
          ({ event }) => event === "agent_memory_extracted",
        );
        const writeBacks = yield* writeBackJobs();

        expect(
          yield* db.connectorResource.findMany({
            where: { externalRef: pullRequestEvent.externalRef },
          }),
        ).toMatchObject([{ title: pullRequestEvent.title }]);
        expect(yield* db.agentMemory.count({ where: { text: REPOSITORY_MEMORY } })).toBe(0);
        expect(extracted).toHaveLength(0);
        expect(writeBacks).toHaveLength(1);
        expect(writeBacks[0]?.payload).toMatchObject({
          organizationId: REINTERSECT_ORG_ID,
          trigger: { _tag: "providerEvent", event: { externalRef: pullRequestEvent.externalRef } },
          memoryIds: [],
        });
        expect(writeBacks[0]?.options).toMatchObject({
          deduplication: { id: "write-back:github:pr:reintersect/reintersect#12:opened" },
        });
        expect(logs.map(({ message }) => String(message)).join("\n")).toContain(
          "Skipped a connector event written by a bot or app",
        );
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "skips a pull request edit that added no text",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const logs: CapturedLog[] = [];

        yield* TestClock.setTime(EXTRACTED_AT);
        yield* seedWorkspaceIntegration("Github");
        yield* ExtractConnectorMemories.run(
          {
            organizationId: REINTERSECT_ORG_ID,
            event: { ...editedPullRequestEvent, comments: [] },
          },
          Option.none(),
        ).pipe(Effect.provide(captureLogs(logs)));

        const extracted = (yield* posthog.getCapturedEvents).filter(
          ({ event }) => event === "agent_memory_extracted",
        );

        expect(yield* db.agentMemory.count({ where: { text: REPOSITORY_MEMORY } })).toBe(0);
        expect(extracted).toHaveLength(0);
        expect(yield* writeBackJobs()).toHaveLength(0);
        expect(logs.map(({ message }) => String(message)).join("\n")).toContain(
          "Skipped a pull request edit that added no text",
        );
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "skips a pull request edit a bot or app made",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const logs: CapturedLog[] = [];

        yield* TestClock.setTime(EXTRACTED_AT);
        yield* seedWorkspaceIntegration("Github");
        yield* ExtractConnectorMemories.run(
          {
            organizationId: REINTERSECT_ORG_ID,
            event: {
              ...editedPullRequestEvent,
              comments: [
                {
                  ...humanEdit,
                  author: { login: "graphite-app[bot]" },
                  bot: true,
                  botName: "graphite-app[bot]",
                },
              ],
            },
          },
          Option.none(),
        ).pipe(Effect.provide(captureLogs(logs)));

        expect(yield* db.agentMemory.count({ where: { text: REPOSITORY_MEMORY } })).toBe(0);
        expect(yield* writeBackJobs()).toHaveLength(0);
        expect(logs.map(({ message }) => String(message)).join("\n")).toContain(
          "Skipped a connector event written by a bot or app",
        );
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "extracts the text a person added to a pull request description",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        yield* TestClock.setTime(EXTRACTED_AT);
        yield* seedWorkspaceIntegration("Github");
        yield* ExtractConnectorMemories.run(
          { organizationId: REINTERSECT_ORG_ID, event: editedPullRequestEvent },
          Option.none(),
        );

        const memories = yield* db.agentMemory.findMany({
          where: { text: REPOSITORY_MEMORY },
          include: { provenance: true },
        });
        const extracted = (yield* posthog.getCapturedEvents).filter(
          ({ event }) => event === "agent_memory_extracted",
        );

        expect(memories).toHaveLength(1);
        expect(memories[0]?.provenance).toEqual([
          expect.objectContaining({
            sourceKey:
              "connector:github:pr:reintersect/reintersect#12:edited:2026-09-16T15:00:00.000Z",
          }),
        ]);
        expect(extracted).toHaveLength(1);
        expect(extracted[0]?.properties).toMatchObject({ message_count: 2 });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "extracts a merged pull request from its one merged fact",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        yield* TestClock.setTime(EXTRACTED_AT);
        yield* seedWorkspaceIntegration("Github");
        yield* runPullRequestEvent;

        const extracted = (yield* posthog.getCapturedEvents).filter(
          ({ event }) => event === "agent_memory_extracted",
        );

        expect(yield* db.agentMemory.count({ where: { text: REPOSITORY_MEMORY } })).toBe(1);
        expect(extracted).toHaveLength(1);
        expect(extracted[0]?.properties).toMatchObject({ message_count: 2 });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

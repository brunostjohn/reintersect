import type { JSONContent } from "@tiptap/core";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { DECISION_DEMO_POST_ID, PrismaService } from "@reintersect/database";
import {
  ExternalReferenceDisconnected,
  getConversationPermalink,
} from "@reintersect/effect/schema";
import {
  ConnectorResources,
  GranolaClient,
  WorkspaceIntegrations,
} from "@reintersect/effect/services";
import { MeilisearchTestLayer } from "@reintersect/effect/test";
import { appUrl } from "@reintersect/effect/utils";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { BackfillPostBindings } from "#jobs/backfillPostBindings";
import { ConnectorScheduling } from "#memory/connectorScheduling";
import { SearchSyncScheduler } from "#services/searchSync";
import { AiGenerationTestLayer } from "#testFixtures/aiGeneration";

const LINKING_POST_ID = "backfill-bindings-linking-post";

const RESOURCE_POST_ID = "backfill-bindings-resource-post";

const PULL_REQUEST_REF = "github:pr:reintersect/reintersect#12";

const PULL_REQUEST_URL = "https://github.com/reintersect/reintersect/pull/12";

const flags = vi.hoisted(() => ({ extras: true }));

vi.mock("#memory/extrasFlag", async () => {
  const { Effect: EffectRuntime } = await import("effect");

  return { memoryExtrasOn: () => EffectRuntime.succeed(flags.extras) };
});

vi.mock("#memory/postLinkJudge", async (importOriginal) => {
  const original = await importOriginal<typeof import("#memory/postLinkJudge")>();
  const { Effect: EffectRuntime } = await import("effect");

  return { ...original, judgePostLinks: () => EffectRuntime.succeedSome([]) };
});

const unusedIntegration = () => Effect.die("WorkspaceIntegrations is not used on this path");

const ConnectorResourcesStub = Layer.succeed(
  ConnectorResources,
  ConnectorResources.make({
    resolveExternalReference: () =>
      Effect.fail(new ExternalReferenceDisconnected({ message: "No workspace connection" })),
    writeConnectorResourceSnapshot: () => Effect.die("Unexpected connector resource write"),
  }),
);

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  MeilisearchTestLayer,
  AiGenerationTestLayer,
  GranolaClient.Default.pipe(Layer.provide(FetchHttpClient.layer)),
  ConnectorResourcesStub,
  Layer.succeed(WorkspaceIntegrations, {
    begin: unusedIntegration,
    findSetup: unusedIntegration,
    complete: unusedIntegration,
    ensureFreshForOrg: unusedIntegration,
    reconcileWebhook: unusedIntegration,
  }),
  Layer.succeed(ConnectorScheduling, {
    scheduleConnectorMemory: () => Effect.void,
    scheduleConnectorImport: () => Effect.void,
    scheduleConnectorMemoryRetraction: () => Effect.void,
    scheduleConnectorResourceResolve: () => Effect.void,
    scheduleConnectorResourceSync: () => Effect.void,
    scheduleMemoryConsolidation: () => Effect.void,
    scheduleConnectorWriteBack: () => Effect.void,
    scheduleResourceWriteBack: () => Effect.void,
    scheduleReferenceContext: () => Effect.void,
    scheduleReferenceContextRefresh: () => Effect.void,
  }),
  Layer.succeed(SearchSyncScheduler, {
    scheduleAgentConversationMessagesSync: () => Effect.void,
    schedulePostSync: () => Effect.void,
    schedulePostDecisionSync: () => Effect.void,
    scheduleMemorySync: () => Effect.void,
    scheduleMemoriesSync: () => Effect.void,
    scheduleAssetSync: () => Effect.void,
    scheduleLinkSync: () => Effect.void,
    scheduleCallTranscriptSync: () => Effect.void,
  }),
);

const paragraph = (...nodes: ReadonlyArray<JSONContent>): JSONContent => ({
  type: "doc",
  content: [{ type: "paragraph", content: [...nodes] }],
});

const plain = (text: string): JSONContent => ({ type: "text", text });

const linked = (href: string): JSONContent => ({
  type: "text",
  text: href,
  marks: [{ type: "link", attrs: { href } }],
});

const seedPost = Effect.fn("test.seedPost")(function* (id: string, content: JSONContent) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.create({
    data: {
      id,
      teamId: ALL_HANDS_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      title: paragraph(plain("Where did we land on the digest window?")),
      content,
    },
  });
});

const seedStaleResource = Effect.fn("test.seedStaleResource")(function* () {
  const db = yield* PrismaService;

  yield* db.connectorResource.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      provider: "Github",
      externalRef: PULL_REQUEST_REF,
      url: PULL_REQUEST_URL,
      title: "Pull request reintersect/reintersect#12",
      description: "",
      details: {},
    },
  });
  yield* db.postResource.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      postId: RESOURCE_POST_ID,
      provider: "Github",
      externalRef: PULL_REQUEST_REF,
      boundBy: "post",
    },
  });
});

const conversationLink = (postId: string) =>
  getConversationPermalink({ origin: appUrl, postId, teamSlug: "all-hands" });

describe("BackfillPostBindings", () => {
  it.effect(
    "binds the conversation links and rebinds the resources of every post in the workspace",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        flags.extras = true;

        yield* seedPost(
          LINKING_POST_ID,
          paragraph(plain("Following on from "), linked(conversationLink(DECISION_DEMO_POST_ID))),
        );
        yield* seedPost(RESOURCE_POST_ID, paragraph(plain("The pull request moved elsewhere.")));
        yield* seedStaleResource();

        yield* BackfillPostBindings.run({ organizationId: REINTERSECT_ORG_ID }, Option.none());

        expect(
          yield* db.postLink.findMany({
            where: { fromPostId: LINKING_POST_ID },
            select: { organizationId: true, toPostId: true, kind: true, source: true },
          }),
        ).toEqual([
          {
            organizationId: REINTERSECT_ORG_ID,
            toPostId: DECISION_DEMO_POST_ID,
            kind: "mention",
            source: "post",
          },
        ]);
        expect(yield* db.postResource.count({ where: { postId: RESOURCE_POST_ID } })).toBe(0);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 120_000 },
  );

  it.effect(
    "keeps the mention pass, rebinds resources and leaves the derived kinds alone while the extras are turned off",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        flags.extras = false;

        yield* seedPost(
          LINKING_POST_ID,
          paragraph(linked(conversationLink(DECISION_DEMO_POST_ID))),
        );
        yield* seedPost(RESOURCE_POST_ID, paragraph(plain("The pull request moved elsewhere.")));
        yield* seedStaleResource();

        yield* BackfillPostBindings.run({ organizationId: REINTERSECT_ORG_ID }, Option.none());

        expect(
          yield* db.postLink.count({ where: { fromPostId: LINKING_POST_ID, kind: "mention" } }),
        ).toBe(1);
        expect(yield* db.postLink.count({ where: { kind: { not: "mention" } } })).toBe(0);
        expect(yield* db.postResource.count({ where: { postId: RESOURCE_POST_ID } })).toBe(0);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 120_000 },
  );
});

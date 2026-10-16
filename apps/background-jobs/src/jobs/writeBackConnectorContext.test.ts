import type { ConnectorMemoryEvent } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { WorkspaceIntegrations } from "@reintersect/effect/services";
import {
  AppSecretsEncryptionTestLayer,
  PosthogTest,
  RedisTestLayer,
} from "@reintersect/effect/test";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Effect, Layer, Option } from "effect";
import { beforeEach, vi } from "vitest";
import { WriteBackConnectorContext } from "#jobs/writeBackConnectorContext";
import { writeBackContentHash } from "#memory/writeBackComment";
import { GithubCoding } from "#services/githubCoding";
import { githubPullRequestEvent as mergedPullRequest } from "#testFixtures/connectorEvents";

const REPOSITORY_ID = "123456789";
const EXTERNAL_REF = "github:pr:reintersect/reintersect#12";
const COMMENT_URL = "https://github.com/reintersect/reintersect/pull/12#issuecomment-9001";

const provider = vi.hoisted(() => ({
  posted: [] as Array<string>,
  edited: [] as Array<{ readonly body: string; readonly commentId: string }>,
}));

vi.mock("#memory/writeBackProvider", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#memory/writeBackProvider")>();
  const { Effect: EffectRuntime } = await import("effect");

  return {
    ...actual,
    postWriteBackComment: ({ body }: { readonly body: string }) =>
      EffectRuntime.sync(() => {
        provider.posted.push(body);

        return { id: "comment-1", url: COMMENT_URL };
      }),
    editWriteBackComment: ({
      body,
      commentId,
    }: {
      readonly body: string;
      readonly commentId: string;
    }) =>
      EffectRuntime.sync(() => {
        provider.edited.push({ body, commentId });

        return { id: commentId, url: `${COMMENT_URL}-edited` };
      }),
  };
});

const openPullRequest: ConnectorMemoryEvent = {
  ...mergedPullRequest,
  eventId: "opened",
  action: "opened",
};

const closedPullRequest: ConnectorMemoryEvent = {
  ...openPullRequest,
  eventId: "closed",
  action: "closed",
};

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  RedisTestLayer,
  AppSecretsEncryptionTestLayer,
  Layer.succeed(GithubCoding, {} as never),
  Layer.succeed(WorkspaceIntegrations, {} as never),
);

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const seedWorkspace = Effect.fn("test.seedWorkspace")(function* () {
  const db = yield* PrismaService;

  yield* db.workspaceIntegration.create({
    data: {
      id: "write-back-job-integration",
      organizationId: REINTERSECT_ORG_ID,
      provider: "Github",
      installedByMemberId: BRUNO_MEMBER_ID,
    },
  });
  yield* db.workspaceIntegrationCircleLink.create({
    data: {
      id: "write-back-job-link",
      organizationId: REINTERSECT_ORG_ID,
      provider: "Github",
      externalId: REPOSITORY_ID,
      externalName: "reintersect/reintersect",
      teamId: ALL_HANDS_TEAM_ID,
    },
  });
});

interface SeedContextPostOptions {
  readonly memoryId: string;
  readonly postId: string;
  readonly title: string;
}

const seedContextPost = Effect.fn("test.seedContextPost")(function* ({
  memoryId,
  postId,
  title,
}: SeedContextPostOptions) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.create({
    data: {
      id: postId,
      teamId: ALL_HANDS_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      aiGeneratedTitle: title,
      title: doc(title),
      content: doc("We keep arguing about digest windows."),
    },
  });
  yield* db.agentMemory.create({
    data: {
      id: memoryId,
      organizationId: REINTERSECT_ORG_ID,
      scopeKind: "workspace",
      scopeKey: `workspace:${REINTERSECT_ORG_ID}`,
      kind: "knowledge",
      text: `The circle settled ${title}.`,
      contentHash: memoryId,
    },
  });
  yield* db.agentMemoryProvenance.create({
    data: {
      memoryId,
      postId,
      sourceKind: "post",
      sourceKey: `${memoryId}-0`,
      observedAt: new Date("2026-09-17T09:00:00.000Z"),
    },
  });
});

const seedFirstContextPost = seedContextPost({
  memoryId: "write-back-memory-a",
  postId: "write-back-post-a",
  title: "Digest windows are four hours",
});

const seedMentionPost = Effect.fn("test.seedMentionPost")(function* (title: string) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.create({
    data: {
      id: "write-back-mention-post",
      teamId: ALL_HANDS_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      aiGeneratedTitle: title,
      title: doc(title),
      content: doc(`We are tracking ${EXTERNAL_REF}.`),
    },
  });
  yield* db.connectorResource.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      provider: "Github",
      externalRef: EXTERNAL_REF,
      url: openPullRequest.url,
      title: openPullRequest.title,
      description: "",
      state: "open",
      details: {
        _tag: "github",
        repositoryId: REPOSITORY_ID,
        repositoryFullName: "reintersect/reintersect",
        number: 12,
      },
      syncedAt: new Date("2026-09-22T09:00:00.000Z"),
    },
  });
  yield* db.postResource.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      postId: "write-back-mention-post",
      provider: "Github",
      externalRef: EXTERNAL_REF,
      boundBy: "post",
    },
  });
});

const runWriteBack = (event: ConnectorMemoryEvent, memoryIds: ReadonlyArray<string>) =>
  WriteBackConnectorContext.run(
    {
      organizationId: REINTERSECT_ORG_ID,
      trigger: { _tag: "providerEvent", event },
      memoryIds,
    },
    Option.none(),
  );

const runPostLinkWriteBack = () =>
  WriteBackConnectorContext.run(
    {
      organizationId: REINTERSECT_ORG_ID,
      trigger: { _tag: "postLink", provider: "github", externalRef: EXTERNAL_REF },
      memoryIds: [],
    },
    Option.none(),
  );

describe("WriteBackConnectorContext", () => {
  beforeEach(() => {
    provider.posted.splice(0);
    provider.edited.splice(0);
  });

  it.effect(
    "posts one comment, stores it and binds the context posts as write-back resources",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        yield* seedWorkspace();
        yield* seedFirstContextPost;
        yield* runWriteBack(openPullRequest, ["write-back-memory-a"]);

        const rows = yield* db.connectorWriteBack.findMany({
          where: { organizationId: REINTERSECT_ORG_ID },
        });
        const resources = yield* db.postResource.findMany({ where: { externalRef: EXTERNAL_REF } });
        const records = yield* db.connectorResource.findMany({
          where: { externalRef: EXTERNAL_REF },
        });
        const captured = (yield* posthog.getCapturedEvents).filter(
          ({ event }) => event === "connector_write_back_posted",
        );

        expect(provider.posted).toHaveLength(1);
        expect(provider.posted[0]).toContain("**Reintersect context**");
        expect(provider.posted[0]).toContain("Digest windows are four hours");
        expect(rows).toMatchObject([
          {
            provider: "Github",
            externalRef: EXTERNAL_REF,
            commentId: "comment-1",
            commentUrl: COMMENT_URL,
            contentHash: writeBackContentHash(String(provider.posted[0])),
          },
        ]);
        expect(resources).toMatchObject([
          { postId: "write-back-post-a", boundBy: "write_back", provider: "Github" },
        ]);
        expect(records).toMatchObject([
          {
            externalRef: EXTERNAL_REF,
            provider: "Github",
            state: "open",
            title: openPullRequest.title,
            url: openPullRequest.url,
          },
        ]);
        expect(captured).toHaveLength(1);
        expect(captured[0]?.properties).toMatchObject({
          provider: "github",
          target_kind: "pull_request",
          context_count: 1,
          edited: false,
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "edits the stored comment when the context changes and repeats nothing when it does not",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        yield* seedWorkspace();
        yield* seedFirstContextPost;
        yield* runWriteBack(openPullRequest, ["write-back-memory-a"]);

        yield* seedContextPost({
          memoryId: "write-back-memory-b",
          postId: "write-back-post-b",
          title: "Write-backs carry titles only",
        });
        yield* db.postResource.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            postId: "write-back-post-b",
            provider: "Github",
            externalRef: EXTERNAL_REF,
            boundBy: "post",
          },
        });
        yield* runWriteBack(openPullRequest, ["write-back-memory-a", "write-back-memory-b"]);
        yield* runWriteBack(openPullRequest, ["write-back-memory-a", "write-back-memory-b"]);

        const row = yield* db.connectorWriteBack.findFirstOrThrow({
          where: { organizationId: REINTERSECT_ORG_ID },
        });
        const captured = (yield* posthog.getCapturedEvents).filter(
          ({ event }) => event === "connector_write_back_posted",
        );

        expect(provider.posted).toHaveLength(1);
        expect(provider.edited).toHaveLength(1);
        expect(provider.edited[0]?.commentId).toBe("comment-1");
        expect(provider.edited[0]?.body).toContain("Write-backs carry titles only");
        expect(row).toMatchObject({
          commentUrl: `${COMMENT_URL}-edited`,
          contentHash: writeBackContentHash(String(provider.edited[0]?.body)),
        });
        expect(captured.map(({ properties }) => properties?.edited)).toStrictEqual([false, true]);
        expect(captured[1]?.properties).toMatchObject({
          context_count: 1,
          mentioned_count: 1,
          trigger: "provider_event",
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "never opens a comment on a merged or closed pull request",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedWorkspace();
        yield* seedFirstContextPost;
        yield* runWriteBack(mergedPullRequest, ["write-back-memory-a"]);
        yield* runWriteBack(closedPullRequest, ["write-back-memory-a"]);

        const rows = yield* db.connectorWriteBack.findMany({
          where: { organizationId: REINTERSECT_ORG_ID },
        });
        const resources = yield* db.postResource.findMany({ where: { externalRef: EXTERNAL_REF } });
        const records = yield* db.connectorResource.findMany({
          where: { externalRef: EXTERNAL_REF },
        });

        expect(provider.posted).toHaveLength(0);
        expect(provider.edited).toHaveLength(0);
        expect(rows).toHaveLength(0);
        expect(resources).toHaveLength(0);
        expect(records).toHaveLength(0);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "writes nothing back when no circle link comments back",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedFirstContextPost;
        yield* runWriteBack(openPullRequest, ["write-back-memory-a"]);

        const rows = yield* db.connectorWriteBack.findMany({
          where: { organizationId: REINTERSECT_ORG_ID },
        });

        expect(provider.posted).toHaveLength(0);
        expect(rows).toHaveLength(0);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
  it.effect(
    "lists the conversations that mention the item when a post link triggers the run",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        yield* seedWorkspace();
        yield* seedMentionPost("Powers, we would like to ask you something");
        yield* runPostLinkWriteBack();

        const rows = yield* db.connectorWriteBack.findMany({
          where: { organizationId: REINTERSECT_ORG_ID },
        });
        const resources = yield* db.postResource.findMany({ where: { externalRef: EXTERNAL_REF } });
        const captured = (yield* posthog.getCapturedEvents).filter(
          ({ event }) => event === "connector_write_back_posted",
        );

        expect(provider.posted).toHaveLength(1);
        expect(provider.posted[0]).toContain("**Mentioned in**");
        expect(provider.posted[0]).toContain("Powers, we would like to ask you something");
        expect(provider.posted[0]).not.toContain("**Reintersect context**");
        expect(rows).toHaveLength(1);
        expect(resources).toMatchObject([{ postId: "write-back-mention-post", boundBy: "post" }]);
        expect(captured[0]?.properties).toMatchObject({
          trigger: "post_link",
          mentioned_count: 1,
          context_count: 0,
          edited: false,
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "drops the mention section on the next edit once the binding is dismissed",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedWorkspace();
        yield* seedMentionPost("Powers, we would like to ask you something");
        yield* seedFirstContextPost;
        yield* runPostLinkWriteBack();

        yield* db.postResource.updateMany({
          where: { postId: "write-back-mention-post", externalRef: EXTERNAL_REF },
          data: { dismissedAt: new Date("2026-09-22T10:00:00.000Z") },
        });
        yield* runWriteBack(openPullRequest, ["write-back-memory-a"]);

        expect(provider.posted).toHaveLength(1);
        expect(provider.edited).toHaveLength(1);
        expect(provider.edited[0]?.body).not.toContain("**Mentioned in**");
        expect(provider.edited[0]?.body).toContain("Digest windows are four hours");
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "writes nothing back when the connector item carries no stored details",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedWorkspace();
        yield* runPostLinkWriteBack();

        const rows = yield* db.connectorWriteBack.findMany({
          where: { organizationId: REINTERSECT_ORG_ID },
        });

        expect(provider.posted).toHaveLength(0);
        expect(rows).toHaveLength(0);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

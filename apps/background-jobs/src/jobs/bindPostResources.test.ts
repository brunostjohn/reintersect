import type { JSONContent } from "@tiptap/core";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { ExternalReferenceDisconnected } from "@reintersect/effect/schema";
import {
  ConnectorResources,
  GranolaClient,
  WorkspaceIntegrations,
} from "@reintersect/effect/services";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { BindPostResources } from "#jobs/bindPostResources";
import { ConnectorSchedulerLive } from "#memory/connectorScheduler";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";

const POST_ID = "bind-resources-post";

const PULL_REQUEST_URL = "https://github.com/reintersect/reintersect/pull/12";

const PULL_REQUEST_REF = "github:pr:reintersect/reintersect#12";

const ISSUE_URL = "https://linear.app/reintersect/issue/ABC-123";

const ISSUE_REF = "linear:issue:ABC-123";

const WRITE_BACK_REF = "github:pr:reintersect/reintersect#99";

const DOCUMENT_ID = "b383cc51-5acb-4218-81ce-b4ad668881e1";

const SHARE_URL = `https://notes.granola.ai/d/${DOCUMENT_ID}`;

const DOCUMENT_REF = `granola:doc:${DOCUMENT_ID}`;

const NOTE_ID = "not_YIIGhgcwCeuFNT";

const MEETING_REF = `granola:meeting:${NOTE_ID}:2026-09-18`;

const SHARE_TOKEN_URL = `https://notes.granola.ai/t/${DOCUMENT_ID}-00b881l8`;

const PULL_REQUEST_NODE = {
  provider: "github",
  identifier: "reintersect/reintersect#12",
  url: PULL_REQUEST_URL,
  title: "Cap the memory window",
};

const ISSUE_NODE = {
  provider: "linear",
  identifier: "ABC-123",
  url: ISSUE_URL,
  title: "Link Linear teams to circles",
};

const flags = vi.hoisted(() => ({ extras: true }));

vi.mock("#memory/extrasFlag", async () => {
  const { Effect: EffectRuntime } = await import("effect");

  return { memoryExtrasOn: () => EffectRuntime.succeed(flags.extras) };
});

const IntegrationsStub = Layer.succeed(WorkspaceIntegrations, {
  ensureFreshForOrg: () => Effect.succeed([]),
} as never);

const schedulingLayer = ConnectorSchedulerLive.pipe(Layer.provideMerge(BackgroundJobsTestLayer));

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
  IntegrationsStub,
  schedulingLayer,
  ConnectorResourcesStub,
  GranolaClient.Default.pipe(Layer.provide(FetchHttpClient.layer)),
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

const referenceNode = (attrs: Record<string, string | null>): JSONContent => ({
  type: "externalReference",
  attrs,
});

const seedPost = Effect.fn("test.seedPost")(function* (content: JSONContent) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.create({
    data: {
      id: POST_ID,
      teamId: ALL_HANDS_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      title: paragraph(plain("Where did we land on the digest window?")),
      content,
    },
  });
});

const seedReply = Effect.fn("test.seedReply")(function* (id: string, content: JSONContent) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPostComment.create({
    data: { id, postId: POST_ID, authorId: BRUNO_MEMBER_ID, content },
  });
});

const boundResources = Effect.fn("test.boundResources")(function* () {
  const db = yield* PrismaService;

  return yield* db.postResource.findMany({
    where: { postId: POST_ID },
    select: { boundBy: true, externalRef: true, provider: true },
    orderBy: { externalRef: "asc" },
  });
});

const savedTitles = Effect.fn("test.savedTitles")(function* () {
  const db = yield* PrismaService;

  return yield* db.postResource.findMany({
    where: { postId: POST_ID },
    select: { boundBy: true, externalRef: true, nodeTitle: true },
    orderBy: { externalRef: "asc" },
  });
});

const connectorResources = Effect.fn("test.connectorResources")(function* () {
  const db = yield* PrismaService;

  return yield* db.connectorResource.findMany({
    select: {
      description: true,
      details: true,
      externalRef: true,
      provider: true,
      state: true,
      syncedAt: true,
      title: true,
      url: true,
    },
    orderBy: { externalRef: "asc" },
  });
});

describe("BindPostResources", () => {
  it.effect(
    "binds the tool links pasted in the post and in its replies",
    () =>
      Effect.gen(function* () {
        flags.extras = true;

        yield* seedPost(
          paragraph(
            plain("Tracking this in "),
            linked(PULL_REQUEST_URL),
            plain(" and nothing else at "),
            linked("https://example.com/not-a-tool"),
          ),
        );
        yield* seedReply("bind-resources-reply-1", paragraph(linked(ISSUE_URL)));
        yield* seedReply("bind-resources-reply-2", paragraph(linked(PULL_REQUEST_URL)));

        yield* BindPostResources.run({ postId: POST_ID }, Option.none());

        expect(yield* boundResources()).toEqual([
          { boundBy: "post", externalRef: PULL_REQUEST_REF, provider: "Github" },
          { boundBy: "post", externalRef: ISSUE_REF, provider: "Linear" },
        ]);
        expect(yield* (yield* BackgroundJobsTest).getScheduledJobs).toContainEqual(
          expect.objectContaining({
            jobId: "sync-connector-resource",
            payload: {
              organizationId: REINTERSECT_ORG_ID,
              externalRef: PULL_REQUEST_REF,
              reason: "placeholder",
            },
          }),
        );
        expect(yield* connectorResources()).toEqual([
          {
            description: "",
            details: {
              _tag: "github",
              kind: "pull_request",
              repositoryFullName: "reintersect/reintersect",
              number: 12,
            },
            externalRef: PULL_REQUEST_REF,
            provider: "Github",
            state: null,
            syncedAt: null,
            title: "Pull request reintersect/reintersect#12",
            url: PULL_REQUEST_URL,
          },
          {
            description: "",
            details: { _tag: "linear", kind: "issue", identifier: "ABC-123" },
            externalRef: ISSUE_REF,
            provider: "Linear",
            state: null,
            syncedAt: null,
            title: "Linear issue ABC-123",
            url: ISSUE_URL,
          },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves a record that was already synchronized alone",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        flags.extras = true;

        yield* db.connectorResource.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            provider: "Github",
            externalRef: PULL_REQUEST_REF,
            url: PULL_REQUEST_URL,
            title: "Cap the memory window",
            description: "Read from the provider.",
            state: "merged",
            details: {
              _tag: "github",
              kind: "pull_request",
              repositoryFullName: "reintersect/reintersect",
              number: 12,
            },
            syncedAt: new Date("2026-09-17T10:00:00.000Z"),
          },
        });
        yield* seedPost(paragraph(linked(PULL_REQUEST_URL)));

        yield* BindPostResources.run({ postId: POST_ID }, Option.none());

        expect(yield* connectorResources()).toMatchObject([
          {
            description: "Read from the provider.",
            state: "merged",
            title: "Cap the memory window",
          },
        ]);
        expect(yield* boundResources()).toHaveLength(1);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "drops the post links that were edited away and keeps the write back rows",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        flags.extras = true;

        yield* seedPost(paragraph(linked(PULL_REQUEST_URL), plain(" then "), linked(ISSUE_URL)));
        yield* BindPostResources.run({ postId: POST_ID }, Option.none());
        yield* db.connectorResource.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            provider: "Github",
            externalRef: WRITE_BACK_REF,
            url: "https://github.com/reintersect/reintersect/pull/99",
            title: "Pull request reintersect/reintersect#99",
            description: "",
            details: { _tag: "github", repositoryFullName: "reintersect/reintersect", number: 99 },
          },
        });
        yield* db.postResource.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            postId: POST_ID,
            provider: "Github",
            externalRef: WRITE_BACK_REF,
            boundBy: "write_back",
          },
        });
        yield* db.teamMessageBoardPost.update({
          where: { id: POST_ID },
          data: { content: paragraph(linked(PULL_REQUEST_URL)) },
        });

        yield* BindPostResources.run({ postId: POST_ID }, Option.none());

        expect(
          (yield* boundResources()).map(({ boundBy, externalRef }) => ({ boundBy, externalRef })),
        ).toEqual([
          { boundBy: "post", externalRef: PULL_REQUEST_REF },
          { boundBy: "write_back", externalRef: WRITE_BACK_REF },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "binds both Granola share shapes to the meeting record the import already wrote",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        flags.extras = true;

        yield* db.connectorResource.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            provider: "Granola",
            externalRef: MEETING_REF,
            url: SHARE_URL,
            title: "Investor pitch framing",
            description: "Reintersect is the central node.",
            details: { _tag: "granola", noteId: NOTE_ID, folderIds: [] },
            syncedAt: new Date("2026-09-21T16:00:00.000Z"),
          },
        });
        yield* seedPost(paragraph(linked(SHARE_TOKEN_URL), plain(" and "), linked(SHARE_URL)));

        yield* BindPostResources.run({ postId: POST_ID }, Option.none());

        expect(yield* boundResources()).toEqual([
          { boundBy: "post", externalRef: MEETING_REF, provider: "Granola" },
        ]);
        expect(yield* connectorResources()).toMatchObject([
          { externalRef: MEETING_REF, title: "Investor pitch framing", url: SHARE_URL },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps a Granola share link it cannot resolve as a placeholder",
    () =>
      Effect.gen(function* () {
        flags.extras = true;

        yield* seedPost(paragraph(linked(SHARE_TOKEN_URL)));

        yield* BindPostResources.run({ postId: POST_ID }, Option.none());

        expect(yield* boundResources()).toEqual([
          { boundBy: "post", externalRef: DOCUMENT_REF, provider: "Granola" },
        ]);
        expect(yield* connectorResources()).toMatchObject([
          {
            details: { _tag: "granola", folderIds: [] },
            externalRef: DOCUMENT_REF,
            syncedAt: null,
            title: "Meeting notes",
            url: SHARE_URL,
          },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "binds nothing while memory or the extras are turned off",
    () =>
      Effect.gen(function* () {
        flags.extras = false;

        yield* seedPost(paragraph(linked(PULL_REQUEST_URL)));
        yield* BindPostResources.run({ postId: POST_ID }, Option.none());

        expect(yield* boundResources()).toEqual([]);
        expect(yield* connectorResources()).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "asks the connector comment to mention the conversation that linked it",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        flags.extras = true;

        yield* seedPost(paragraph(linked(PULL_REQUEST_URL), plain(" and "), linked(SHARE_URL)));
        yield* BindPostResources.run({ postId: POST_ID }, Option.none());

        const afterBinding = yield* (yield* BackgroundJobsTest).getScheduledJobs;

        expect(
          afterBinding.filter(({ jobId }) => jobId === "write-back-connector-context"),
        ).toStrictEqual([
          expect.objectContaining({
            jobId: "write-back-connector-context",
            payload: {
              organizationId: REINTERSECT_ORG_ID,
              trigger: {
                _tag: "postLink",
                provider: "github",
                externalRef: PULL_REQUEST_REF,
              },
              memoryIds: [],
            },
          }),
        ]);

        yield* db.teamMessageBoardPost.update({
          where: { id: POST_ID },
          data: { content: paragraph(plain("Nothing links out any more.")) },
        });
        yield* BindPostResources.run({ postId: POST_ID }, Option.none());

        const afterRemoval = yield* (yield* BackgroundJobsTest).getScheduledJobs;

        expect(
          afterRemoval.filter(({ jobId }) => jobId === "write-back-connector-context"),
        ).toHaveLength(2);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

describe("BindPostResources reference nodes", () => {
  it.effect(
    "binds the reference nodes a post and its replies carry, with the name each saved",
    () =>
      Effect.gen(function* () {
        flags.extras = true;

        yield* seedPost(paragraph(referenceNode(PULL_REQUEST_NODE)));
        yield* seedReply("bind-resources-reply-node", paragraph(referenceNode(ISSUE_NODE)));

        yield* BindPostResources.run({ postId: POST_ID }, Option.none());

        expect(yield* savedTitles()).toEqual([
          { boundBy: "post", externalRef: PULL_REQUEST_REF, nodeTitle: PULL_REQUEST_NODE.title },
          { boundBy: "post", externalRef: ISSUE_REF, nodeTitle: ISSUE_NODE.title },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves a plain link without a saved name",
    () =>
      Effect.gen(function* () {
        flags.extras = true;

        yield* seedPost(paragraph(linked(ISSUE_URL)));

        yield* BindPostResources.run({ postId: POST_ID }, Option.none());

        expect(yield* savedTitles()).toEqual([
          { boundBy: "post", externalRef: ISSUE_REF, nodeTitle: null },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps one binding when a node and a plain link carry the same reference",
    () =>
      Effect.gen(function* () {
        flags.extras = true;

        yield* seedPost(
          paragraph(referenceNode(PULL_REQUEST_NODE), plain(" and "), linked(PULL_REQUEST_URL)),
        );

        yield* BindPostResources.run({ postId: POST_ID }, Option.none());

        expect(yield* savedTitles()).toEqual([
          { boundBy: "post", externalRef: PULL_REQUEST_REF, nodeTitle: PULL_REQUEST_NODE.title },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "follows the name the node carries when the document renames it",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        flags.extras = true;

        yield* seedPost(paragraph(referenceNode(PULL_REQUEST_NODE)));
        yield* BindPostResources.run({ postId: POST_ID }, Option.none());
        yield* db.teamMessageBoardPost.update({
          where: { id: POST_ID },
          data: {
            content: paragraph(
              referenceNode({ ...PULL_REQUEST_NODE, title: "Cap the extraction window" }),
            ),
          },
        });

        yield* BindPostResources.run({ postId: POST_ID }, Option.none());

        expect(yield* savedTitles()).toEqual([
          {
            boundBy: "post",
            externalRef: PULL_REQUEST_REF,
            nodeTitle: "Cap the extraction window",
          },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "clears the saved name once no node carries the reference any more",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        flags.extras = true;

        yield* seedPost(paragraph(referenceNode(PULL_REQUEST_NODE)));
        yield* BindPostResources.run({ postId: POST_ID }, Option.none());
        yield* db.teamMessageBoardPost.update({
          where: { id: POST_ID },
          data: { content: paragraph(linked(PULL_REQUEST_URL)) },
        });

        yield* BindPostResources.run({ postId: POST_ID }, Option.none());

        expect(yield* savedTitles()).toEqual([
          { boundBy: "post", externalRef: PULL_REQUEST_REF, nodeTitle: null },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

const DISMISSED_AT = new Date("2026-09-20T09:00:00.000Z");

describe("BindPostResources dismissals", () => {
  it.effect(
    "keeps a dismissed link dismissed when the conversation is edited",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        flags.extras = true;

        yield* seedPost(paragraph(linked(PULL_REQUEST_URL), plain(" then "), linked(ISSUE_URL)));
        yield* BindPostResources.run({ postId: POST_ID }, Option.none());
        yield* db.postResource.updateMany({
          where: { postId: POST_ID, externalRef: PULL_REQUEST_REF },
          data: { dismissedAt: DISMISSED_AT, dismissedById: BRUNO_MEMBER_ID },
        });
        yield* db.teamMessageBoardPost.update({
          where: { id: POST_ID },
          data: { content: paragraph(linked(PULL_REQUEST_URL)) },
        });

        yield* BindPostResources.run({ postId: POST_ID }, Option.none());

        expect(
          yield* db.postResource.findFirstOrThrow({
            where: { postId: POST_ID, externalRef: PULL_REQUEST_REF },
            select: { boundBy: true, dismissedAt: true, dismissedById: true },
          }),
        ).toStrictEqual({
          boundBy: "post",
          dismissedAt: DISMISSED_AT,
          dismissedById: BRUNO_MEMBER_ID,
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps a dismissed binding while its node stays and drops it once the node goes",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        flags.extras = true;

        yield* seedPost(
          paragraph(referenceNode(PULL_REQUEST_NODE), plain(" then "), linked(ISSUE_URL)),
        );
        yield* BindPostResources.run({ postId: POST_ID }, Option.none());
        yield* db.postResource.updateMany({
          where: { postId: POST_ID, externalRef: PULL_REQUEST_REF },
          data: { dismissedAt: DISMISSED_AT, dismissedById: BRUNO_MEMBER_ID },
        });

        yield* BindPostResources.run({ postId: POST_ID }, Option.none());

        expect(
          yield* db.postResource.findFirstOrThrow({
            where: { postId: POST_ID, externalRef: PULL_REQUEST_REF },
            select: { dismissedAt: true, nodeTitle: true },
          }),
        ).toStrictEqual({ dismissedAt: DISMISSED_AT, nodeTitle: PULL_REQUEST_NODE.title });

        yield* db.teamMessageBoardPost.update({
          where: { id: POST_ID },
          data: { content: paragraph(linked(ISSUE_URL)) },
        });

        yield* BindPostResources.run({ postId: POST_ID }, Option.none());

        expect(yield* savedTitles()).toEqual([
          { boundBy: "post", externalRef: ISSUE_REF, nodeTitle: null },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

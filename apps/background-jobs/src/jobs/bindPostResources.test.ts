import type { JSONContent } from "@tiptap/core";
import type { ConversationStatusEventPayload } from "#circleChat/status/schema";
import type { ConnectorSchedulingService } from "#memory/connectorScheduling";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { normalizeLinkUrl } from "@reintersect/effect/links";
import {
  connectorResourceRefDetails,
  ExternalReferenceDisconnected,
  getConversationPermalink,
} from "@reintersect/effect/schema";
import {
  ConnectorResources,
  GranolaClient,
  recordAppCircleInvitations,
  WorkspaceIntegrations,
} from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Context, Effect, Layer, Option, Ref } from "effect";
import { vi } from "vitest";
import { CircleChatScheduling } from "#circleChat/scheduling";
import { BindPostResources } from "#jobs/bindPostResources";
import { ConnectorScheduling } from "#memory/connectorScheduling";
import { SearchSyncSchedulerLive } from "#services/searchSyncScheduler";
import { BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";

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

const ARTICLE_URL = "https://example.com/articles/digest-window";

const ARTICLE_REF = `web:${normalizeLinkUrl(ARTICLE_URL)}`;

const IMAGE_URL = "https://example.com/assets/diagram.png";

const IMAGE_REF = `web:${normalizeLinkUrl(IMAGE_URL)}`;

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

interface ScheduledCall {
  readonly method: keyof ConnectorSchedulingService;
  readonly options: unknown;
}

class ScheduledCalls extends Context.Tag("test/bindPostResources/ScheduledCalls")<
  ScheduledCalls,
  Ref.Ref<ReadonlyArray<ScheduledCall>>
>() {}

const RecordingSchedulingLayer = Layer.effect(
  ConnectorScheduling,
  Effect.gen(function* () {
    const calls = yield* ScheduledCalls;

    const record = (method: keyof ConnectorSchedulingService) => (options: unknown) =>
      Ref.update(calls, Array.append({ method, options }));

    return {
      scheduleConnectorMemory: record("scheduleConnectorMemory"),
      scheduleConnectorImport: record("scheduleConnectorImport"),
      scheduleMemoryConsolidation: record("scheduleMemoryConsolidation"),
      scheduleConnectorMemoryRetraction: record("scheduleConnectorMemoryRetraction"),
      scheduleConnectorResourceResolve: record("scheduleConnectorResourceResolve"),
      scheduleConnectorResourceSync: record("scheduleConnectorResourceSync"),
      scheduleConnectorWriteBack: record("scheduleConnectorWriteBack"),
      scheduleResourceWriteBack: record("scheduleResourceWriteBack"),
      scheduleReferenceContext: record("scheduleReferenceContext"),
      scheduleReferenceContextRefresh: record("scheduleReferenceContextRefresh"),
    };
  }),
).pipe(
  Layer.provideMerge(Layer.effect(ScheduledCalls, Ref.make<ReadonlyArray<ScheduledCall>>([]))),
);

const scheduledWith = Effect.fn("test.scheduledWith")(function* (
  method: keyof ConnectorSchedulingService,
) {
  const calls = yield* ScheduledCalls;

  return Array.filterMap(yield* Ref.get(calls), (call) =>
    call.method === method ? Option.some(call.options) : Option.none(),
  );
});

const IntegrationsStub = Layer.succeed(WorkspaceIntegrations, {
  ensureFreshForOrg: () => Effect.succeed([]),
} as never);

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
  RecordingSchedulingLayer,
  SearchSyncSchedulerLive.pipe(Layer.provideMerge(BackgroundJobsTestLayer)),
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

const referenceBlock = (attrs: Record<string, string | null>): JSONContent => ({
  type: "referenceBlock",
  attrs,
});

const webAttrs = (url: string, title: string | null = null) => ({
  provider: "web",
  identifier: normalizeLinkUrl(url),
  url,
  title,
});

const bind = BindPostResources.run({ postId: POST_ID }, Option.none());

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
    data: { id, postId: POST_ID, authorId: FABIA_MEMBER_ID, content },
  });
});

const editPost = Effect.fn("test.editPost")(function* (content: JSONContent) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.update({ where: { id: POST_ID }, data: { content } });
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

const occurrences = Effect.fn("test.occurrences")(function* () {
  const db = yield* PrismaService;

  return yield* db.referenceOccurrence.findMany({
    where: { postId: POST_ID },
    select: {
      authorMemberId: true,
      externalRef: true,
      form: true,
      position: true,
      replyId: true,
      sourceKind: true,
    },
    orderBy: [{ sourceKind: "asc" }, { sourceId: "asc" }, { position: "asc" }],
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
            linked(ARTICLE_URL),
          ),
        );
        yield* seedReply("bind-resources-reply-1", paragraph(linked(ISSUE_URL)));
        yield* seedReply("bind-resources-reply-2", paragraph(linked(PULL_REQUEST_URL)));

        yield* bind;

        expect(yield* boundResources()).toEqual([
          { boundBy: "post", externalRef: PULL_REQUEST_REF, provider: "Github" },
          { boundBy: "post", externalRef: ISSUE_REF, provider: "Linear" },
        ]);
        expect(yield* scheduledWith("scheduleConnectorResourceSync")).toContainEqual({
          organizationId: REINTERSECT_ORG_ID,
          externalRef: PULL_REQUEST_REF,
          reason: "placeholder",
        });
        expect(yield* connectorResources()).toMatchObject([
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
            syncedAt: null,
            title: "Pull request reintersect/reintersect#12",
            url: PULL_REQUEST_URL,
          },
          {
            details: { _tag: "linear", kind: "issue", identifier: "ABC-123" },
            externalRef: ISSUE_REF,
            provider: "Linear",
          },
          { externalRef: ARTICLE_REF, provider: "Web", url: ARTICLE_URL },
        ]);
        expect(yield* occurrences()).toEqual([
          {
            authorMemberId: BRUNO_MEMBER_ID,
            externalRef: PULL_REQUEST_REF,
            form: "link",
            position: 0,
            replyId: null,
            sourceKind: "post",
          },
          {
            authorMemberId: BRUNO_MEMBER_ID,
            externalRef: ARTICLE_REF,
            form: "link",
            position: 1,
            replyId: null,
            sourceKind: "post",
          },
          {
            authorMemberId: FABIA_MEMBER_ID,
            externalRef: ISSUE_REF,
            form: "link",
            position: 0,
            replyId: "bind-resources-reply-1",
            sourceKind: "reply",
          },
          {
            authorMemberId: FABIA_MEMBER_ID,
            externalRef: PULL_REQUEST_REF,
            form: "link",
            position: 0,
            replyId: "bind-resources-reply-2",
            sourceKind: "reply",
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

        yield* bind;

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
        yield* bind;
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
        yield* editPost(paragraph(linked(PULL_REQUEST_URL)));

        yield* bind;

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

        yield* bind;

        expect(yield* boundResources()).toEqual([
          { boundBy: "post", externalRef: MEETING_REF, provider: "Granola" },
        ]);
        expect(yield* connectorResources()).toMatchObject([
          { externalRef: MEETING_REF, title: "Investor pitch framing", url: SHARE_URL },
        ]);
        expect(yield* occurrences()).toMatchObject([
          { externalRef: MEETING_REF, form: "link", position: 0 },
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

        yield* bind;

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
});

describe("BindPostResources reference rules", () => {
  it.effect(
    "records twenty references per message in document order with chips first",
    () =>
      Effect.gen(function* () {
        flags.extras = true;

        yield* seedPost(
          paragraph(
            ...Array.makeBy(5, (index) => linked(`https://example.com/link/${index}`)),
            ...Array.makeBy(18, (index) =>
              referenceNode(webAttrs(`https://example.com/chip/${index}`)),
            ),
          ),
        );

        yield* bind;

        const recorded = yield* occurrences();

        expect(Array.map(recorded, ({ externalRef, form }) => [form, externalRef])).toEqual([
          ...Array.makeBy(18, (index) => [
            "chip",
            `web:${normalizeLinkUrl(`https://example.com/chip/${index}`)}`,
          ]),
          ...Array.makeBy(2, (index) => [
            "link",
            `web:${normalizeLinkUrl(`https://example.com/link/${index}`)}`,
          ]),
        ]);
        expect(Array.map(recorded, ({ position }) => position)).toEqual(
          Array.makeBy(20, (index) => index),
        );
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the block when a block and a link carry the same record",
    () =>
      Effect.gen(function* () {
        flags.extras = true;

        yield* seedPost(
          paragraph(linked(PULL_REQUEST_URL), plain(" and "), referenceBlock(PULL_REQUEST_NODE)),
        );

        yield* bind;

        expect(yield* occurrences()).toMatchObject([
          { externalRef: PULL_REQUEST_REF, form: "block", position: 0 },
        ]);
        expect(yield* savedTitles()).toEqual([
          { boundBy: "post", externalRef: PULL_REQUEST_REF, nodeTitle: PULL_REQUEST_NODE.title },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps a plain web link out of the ledger but binds a web chip and a plain GitHub link",
    () =>
      Effect.gen(function* () {
        flags.extras = true;

        yield* seedPost(
          paragraph(
            linked(ARTICLE_URL),
            plain(" and "),
            linked(PULL_REQUEST_URL),
            plain(" and "),
            referenceNode(webAttrs("https://example.com/chipped", "Chipped page")),
          ),
        );

        yield* bind;

        expect(yield* savedTitles()).toEqual([
          { boundBy: "post", externalRef: PULL_REQUEST_REF, nodeTitle: null },
          {
            boundBy: "post",
            externalRef: `web:${normalizeLinkUrl("https://example.com/chipped")}`,
            nodeTitle: "Chipped page",
          },
        ]);
        expect(Array.map(yield* occurrences(), ({ externalRef }) => externalRef)).toContain(
          ARTICLE_REF,
        );
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "skips app and media link marks but keeps a chip that points at an image",
    () =>
      Effect.gen(function* () {
        flags.extras = true;

        yield* seedPost(
          paragraph(
            linked(`${appUrl}/settings/profile`),
            plain(" and "),
            linked("https://example.com/assets/other.png"),
            plain(" and "),
            referenceNode(webAttrs(IMAGE_URL, "Diagram")),
          ),
        );

        yield* bind;

        expect(yield* occurrences()).toMatchObject([
          { externalRef: IMAGE_REF, form: "chip", position: 0 },
        ]);
        expect(yield* savedTitles()).toEqual([
          { boundBy: "post", externalRef: IMAGE_REF, nodeTitle: "Diagram" },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "replaces the occurrences when the post and its replies change",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        flags.extras = true;

        yield* seedPost(
          paragraph(linked(PULL_REQUEST_URL), linked(ISSUE_URL), linked(ARTICLE_URL)),
        );
        yield* seedReply("bind-resources-reply-kept", paragraph(linked(ISSUE_URL)));
        yield* seedReply("bind-resources-reply-emptied", paragraph(linked(ARTICLE_URL)));
        yield* bind;
        yield* editPost(paragraph(linked(ARTICLE_URL), linked(PULL_REQUEST_URL)));
        yield* db.teamMessageBoardPostComment.update({
          where: { id: "bind-resources-reply-emptied" },
          data: { content: paragraph(plain("Never mind.")) },
        });

        yield* bind;

        expect(
          Array.map(yield* occurrences(), ({ externalRef, position, replyId }) => ({
            externalRef,
            position,
            replyId,
          })),
        ).toEqual([
          { externalRef: ARTICLE_REF, position: 0, replyId: null },
          { externalRef: PULL_REQUEST_REF, position: 1, replyId: null },
          { externalRef: ISSUE_REF, position: 0, replyId: "bind-resources-reply-kept" },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

describe("BindPostResources block contexts", () => {
  it.effect(
    "asks for a context line for each block and none for a chip",
    () =>
      Effect.gen(function* () {
        flags.extras = true;

        yield* seedPost(paragraph(referenceBlock(PULL_REQUEST_NODE)));
        yield* seedReply(
          "bind-resources-reply-block",
          paragraph(referenceBlock(webAttrs(ARTICLE_URL)), referenceNode(ISSUE_NODE)),
        );

        yield* bind;

        expect(yield* scheduledWith("scheduleReferenceContext")).toEqual([
          { commentId: null, externalRef: PULL_REQUEST_REF, postId: POST_ID },
          { commentId: "bind-resources-reply-block", externalRef: ARTICLE_REF, postId: POST_ID },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "deletes the context line of a block that was removed",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        flags.extras = true;

        yield* seedPost(
          paragraph(referenceBlock(PULL_REQUEST_NODE), referenceBlock(webAttrs(ARTICLE_URL))),
        );
        yield* bind;
        yield* db.referenceContext.createMany({
          data: [
            {
              organizationId: REINTERSECT_ORG_ID,
              postId: POST_ID,
              hostKey: "post",
              provider: "Github",
              externalRef: PULL_REQUEST_REF,
            },
            {
              organizationId: REINTERSECT_ORG_ID,
              postId: POST_ID,
              hostKey: "post",
              provider: "Web",
              externalRef: ARTICLE_REF,
            },
          ],
        });
        yield* editPost(
          paragraph(referenceBlock(webAttrs(ARTICLE_URL)), referenceNode(PULL_REQUEST_NODE)),
        );

        yield* bind;

        expect(
          yield* db.referenceContext.findMany({
            where: { postId: POST_ID },
            select: { externalRef: true, hostKey: true },
          }),
        ).toEqual([{ externalRef: ARTICLE_REF, hostKey: "post" }]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

describe("BindPostResources write-backs", () => {
  it.effect(
    "asks the connector comment to mention the conversation that linked it",
    () =>
      Effect.gen(function* () {
        flags.extras = true;

        yield* seedPost(paragraph(linked(PULL_REQUEST_URL), plain(" and "), linked(SHARE_URL)));
        yield* bind;

        expect(yield* scheduledWith("scheduleResourceWriteBack")).toEqual([
          { externalRef: PULL_REQUEST_REF, organizationId: REINTERSECT_ORG_ID, provider: "github" },
        ]);

        yield* editPost(paragraph(plain("Nothing links out any more.")));
        yield* bind;

        expect(yield* scheduledWith("scheduleResourceWriteBack")).toHaveLength(2);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "binds without asking for write-backs while the extras are turned off",
    () =>
      Effect.gen(function* () {
        flags.extras = false;

        yield* seedPost(paragraph(linked(PULL_REQUEST_URL)));
        yield* bind;

        expect(yield* boundResources()).toEqual([
          { boundBy: "post", externalRef: PULL_REQUEST_REF, provider: "Github" },
        ]);
        expect(yield* occurrences()).toHaveLength(1);
        expect(yield* scheduledWith("scheduleResourceWriteBack")).toEqual([]);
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

        yield* bind;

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

        yield* bind;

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

        yield* bind;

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
        flags.extras = true;

        yield* seedPost(paragraph(referenceNode(PULL_REQUEST_NODE)));
        yield* bind;
        yield* editPost(
          paragraph(referenceNode({ ...PULL_REQUEST_NODE, title: "Cap the extraction window" })),
        );

        yield* bind;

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
        flags.extras = true;

        yield* seedPost(paragraph(referenceNode(PULL_REQUEST_NODE)));
        yield* bind;
        yield* editPost(paragraph(linked(PULL_REQUEST_URL)));

        yield* bind;

        expect(yield* savedTitles()).toEqual([
          { boundBy: "post", externalRef: PULL_REQUEST_REF, nodeTitle: null },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

describe("BindPostResources self references", () => {
  it.effect(
    "leaves a conversation out of its own ledger",
    () =>
      Effect.gen(function* () {
        flags.extras = true;

        const permalink = getConversationPermalink({
          origin: appUrl,
          postId: POST_ID,
          teamSlug: "all-hands",
        });

        yield* seedPost(paragraph(linked(PULL_REQUEST_URL)));
        yield* seedReply(
          "bind-resources-reply-self",
          paragraph(
            referenceNode({
              provider: "reintersect",
              identifier: `post:${POST_ID}`,
              url: permalink,
              title: "Conversation",
            }),
          ),
        );

        yield* bind;

        expect(yield* boundResources()).toEqual([
          { boundBy: "post", externalRef: PULL_REQUEST_REF, provider: "Github" },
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
        yield* bind;
        yield* db.postResource.updateMany({
          where: { postId: POST_ID, externalRef: PULL_REQUEST_REF },
          data: { dismissedAt: DISMISSED_AT, dismissedById: BRUNO_MEMBER_ID },
        });
        yield* editPost(paragraph(linked(PULL_REQUEST_URL)));

        yield* bind;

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
        yield* bind;
        yield* db.postResource.updateMany({
          where: { postId: POST_ID, externalRef: PULL_REQUEST_REF },
          data: { dismissedAt: DISMISSED_AT, dismissedById: BRUNO_MEMBER_ID },
        });

        yield* bind;

        expect(
          yield* db.postResource.findFirstOrThrow({
            where: { postId: POST_ID, externalRef: PULL_REQUEST_REF },
            select: { dismissedAt: true, nodeTitle: true },
          }),
        ).toStrictEqual({ dismissedAt: DISMISSED_AT, nodeTitle: PULL_REQUEST_NODE.title });

        yield* editPost(paragraph(linked(ISSUE_URL)));

        yield* bind;

        expect(yield* savedTitles()).toEqual([
          { boundBy: "post", externalRef: ISSUE_REF, nodeTitle: null },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

describe("BindPostResources moved messages", () => {
  const MOVED_TO_POST_ID = "bind-resources-moved-to";

  const MOVED_REPLY_ID = "bind-resources-moved-reply";

  it.effect(
    "moves a message's bindings to the conversation it was filed into once both rebind",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        flags.extras = false;

        yield* seedPost(paragraph(plain("Where did we land on the digest window?")));
        yield* seedReply(MOVED_REPLY_ID, paragraph(linked(ISSUE_URL)));
        yield* bind;
        yield* db.teamMessageBoardPost.create({
          data: {
            id: MOVED_TO_POST_ID,
            teamId: ALL_HANDS_TEAM_ID,
            authorId: BRUNO_MEMBER_ID,
            title: paragraph(plain("Linking Linear teams")),
            content: paragraph(plain("Started from a chat message")),
          },
        });
        yield* db.teamMessageBoardPostComment.update({
          where: { id: MOVED_REPLY_ID },
          data: { postId: MOVED_TO_POST_ID },
        });

        yield* BindPostResources.run({ postId: MOVED_TO_POST_ID }, Option.none());
        yield* bind;
        yield* bind;

        expect(yield* boundResources()).toEqual([]);
        expect(yield* occurrences()).toEqual([]);
        expect(
          yield* db.postResource.findMany({
            where: { postId: MOVED_TO_POST_ID },
            select: { boundBy: true, externalRef: true },
          }),
        ).toEqual([{ boundBy: "post", externalRef: ISSUE_REF }]);
        expect(
          yield* db.referenceOccurrence.findMany({
            where: { replyId: MOVED_REPLY_ID },
            select: { externalRef: true, postId: true },
          }),
        ).toEqual([{ externalRef: ISSUE_REF, postId: MOVED_TO_POST_ID }]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

describe("BindPostResources imported history", () => {
  const HISTORY_AT = new Date("2026-08-04T09:30:00.000Z");

  const IMPORT_ID = "bind-resources-import";

  const IMPORTED_REPLY_ID = "bind-resources-imported-reply";

  const NEXT_PULL_REQUEST_URL = "https://github.com/reintersect/reintersect/pull/13";

  const NEXT_PULL_REQUEST_REF = "github:pr:reintersect/reintersect#13";

  class StatusEvents extends Context.Tag("test/bindPostResources/StatusEvents")<
    StatusEvents,
    Ref.Ref<ReadonlyArray<ConversationStatusEventPayload>>
  >() {}

  const quiet = () => Effect.void;

  const StatusEventsLayer = Layer.effect(
    CircleChatScheduling,
    Effect.map(StatusEvents, (events) => ({
      statusEvent: (payload: ConversationStatusEventPayload) =>
        Ref.update(events, Array.append(payload)),
      callTopics: quiet,
      agentTurn: quiet,
      appMessageFiled: quiet,
      appConversationUpdated: quiet,
      appConversationAgreed: quiet,
    })),
  ).pipe(
    Layer.provideMerge(
      Layer.effect(StatusEvents, Ref.make<ReadonlyArray<ConversationStatusEventPayload>>([])),
    ),
  );

  const historyTestLayer = Layer.merge(testLayer, StatusEventsLayer);

  const startedWork = Effect.map(Effect.flatMap(StatusEvents, Ref.get), (events) =>
    Array.map(events, ({ event }) => event),
  );

  const writtenBack = scheduledWith("scheduleResourceWriteBack");

  const writeBackOf = (externalRef: string) => expect.objectContaining({ externalRef });

  const openPullRequest = (reference: string) => ({
    _tag: "PullRequest",
    reference,
    state: "open",
  });

  const seedImportedConversation = Effect.gen(function* () {
    const db = yield* PrismaService;

    const app = yield* db.app.create({
      data: {
        slug: "deploys",
        name: "Deploys",
        organizationId: REINTERSECT_ORG_ID,
        clientId: "deploys-client",
      },
      select: { id: true },
    });
    const version = yield* db.appVersion.create({
      data: {
        appId: app.id,
        number: 1,
        manifest: { events: ["reference.created", "reference.removed"] },
        manifestHash: "manifest-hash",
        accessDigest: "access-digest",
        status: "Published",
        createdVia: "Member",
      },
      select: { id: true },
    });
    const install = yield* db.appInstall.create({
      data: {
        appId: app.id,
        organizationId: REINTERSECT_ORG_ID,
        kind: "Workspace",
        versionId: version.id,
        scopes: ["conversations:read"],
      },
      select: { id: true },
    });
    const identifier = `${app.id}:deployment:dpl_1`;
    const pullRequests = [
      { externalRef: PULL_REQUEST_REF, url: PULL_REQUEST_URL },
      { externalRef: NEXT_PULL_REQUEST_REF, url: NEXT_PULL_REQUEST_URL },
    ];

    yield* db.connectorResource.createMany({
      data: [
        ...Array.map(pullRequests, ({ externalRef, url }) => ({
          organizationId: REINTERSECT_ORG_ID,
          provider: "Github" as const,
          externalRef,
          url,
          title: externalRef,
          description: "",
          details: connectorResourceRefDetails({ provider: "Github", externalRef, url }),
          state: "open",
          syncedAt: HISTORY_AT,
        })),
        {
          organizationId: REINTERSECT_ORG_ID,
          provider: "Integration" as const,
          externalRef: `integration:${identifier}`,
          url: "https://deploys.example.com/acme/web/dpl_1",
          title: "Deploy dpl_1",
          description: "Ready in production",
          details: { _tag: "integration", version: 3, access: "granted", revision: 7 },
          syncedAt: HISTORY_AT,
        },
      ],
    });
    yield* recordAppCircleInvitations([{ installId: install.id, circleId: ALL_HANDS_TEAM_ID }]);
    yield* db.team.update({ where: { id: ALL_HANDS_TEAM_ID }, data: { kind: "chat" } });
    yield* seedPost(paragraph(plain("Where did we land on the digest window?")));
    yield* db.conversationCard.create({
      data: { id: POST_ID, teamId: ALL_HANDS_TEAM_ID, titleText: "Digest window" },
    });
    yield* db.teamMessageBoardPostComment.create({
      data: {
        id: IMPORTED_REPLY_ID,
        postId: POST_ID,
        teamId: ALL_HANDS_TEAM_ID,
        filing: "machine",
        authorId: FABIA_MEMBER_ID,
        createdAt: HISTORY_AT,
        content: paragraph(
          plain("Shipped "),
          referenceNode({
            provider: "integration",
            identifier,
            url: "https://deploys.example.com/acme/web/dpl_1",
            title: null,
          }),
          plain(" for "),
          linked(PULL_REQUEST_URL),
        ),
      },
    });
    yield* db.chatImport.create({
      data: {
        id: IMPORT_ID,
        organizationId: REINTERSECT_ORG_ID,
        provider: "slack",
        source: "export",
        historyMode: "chat",
      },
    });
    yield* db.chatArchiveMessage.create({
      data: {
        id: "bind-resources-archive",
        organizationId: REINTERSECT_ORG_ID,
        importId: IMPORT_ID,
        provider: "slack",
        teamId: ALL_HANDS_TEAM_ID,
        sourceChannelId: "C_ENG",
        sourceChannelName: "eng",
        sourceMessageId: "1754299800.000100",
        kind: "message",
        plainText: "Shipped",
        createdAt: HISTORY_AT,
        commentId: IMPORTED_REPLY_ID,
        materializedAt: HISTORY_AT,
      },
    });

    return { identifier, installId: install.id };
  });

  it.effect(
    "binds imported history silently and announces only what live replies bring in",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        flags.extras = true;

        const { identifier, installId } = yield* seedImportedConversation;
        const deliveries = db.appDelivery.count({ where: { installId } });

        yield* bind;

        expect(yield* boundResources()).toEqual([
          { boundBy: "post", externalRef: PULL_REQUEST_REF, provider: "Github" },
          { boundBy: "post", externalRef: `integration:${identifier}`, provider: "Integration" },
        ]);
        expect(
          yield* db.referenceOccurrence.findMany({
            where: { replyId: IMPORTED_REPLY_ID },
            select: { postId: true, createdAt: true },
          }),
        ).toEqual([
          { postId: POST_ID, createdAt: HISTORY_AT },
          { postId: POST_ID, createdAt: HISTORY_AT },
        ]);
        expect(yield* startedWork).toEqual([]);
        expect(yield* writtenBack).toEqual([]);
        expect(yield* deliveries).toBe(0);

        yield* seedReply("bind-resources-live-quiet", paragraph(plain("Any update on this?")));
        yield* bind;

        expect(yield* startedWork).toEqual([]);
        expect(yield* writtenBack).toEqual([]);
        expect(yield* deliveries).toBe(0);

        yield* seedReply(
          "bind-resources-live-next",
          paragraph(plain("Follow-up in "), linked(NEXT_PULL_REQUEST_URL)),
        );
        yield* bind;

        expect(yield* startedWork).toEqual([openPullRequest(NEXT_PULL_REQUEST_REF)]);
        expect(yield* writtenBack).toEqual([writeBackOf(NEXT_PULL_REQUEST_REF)]);
        expect(yield* deliveries).toBe(0);

        yield* seedReply(
          "bind-resources-live-again",
          paragraph(plain("Still waiting on "), linked(PULL_REQUEST_URL)),
        );
        yield* bind;
        yield* bind;

        expect(yield* startedWork).toEqual([
          openPullRequest(NEXT_PULL_REQUEST_REF),
          openPullRequest(PULL_REQUEST_REF),
        ]);
        expect(yield* writtenBack).toEqual([
          writeBackOf(NEXT_PULL_REQUEST_REF),
          writeBackOf(PULL_REQUEST_REF),
        ]);
        expect(yield* deliveries).toBe(0);
      }).pipe(Effect.provide(historyTestLayer)),
    { timeout: 60_000 },
  );
});

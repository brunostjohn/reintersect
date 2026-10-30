import type { JSONContent } from "@tiptap/core";
import type { ScheduleReferenceContextOptions } from "#memory/connectorScheduling";
import type { LinkSyncReference } from "#services/searchSync";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { normalizeLinkUrl } from "@reintersect/effect/links";
import { ExternalReferenceDisconnected } from "@reintersect/effect/schema";
import {
  ConnectorResources,
  GranolaClient,
  recordAppCircleInvitations,
  WorkspaceIntegrations,
} from "@reintersect/effect/services";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Context, Effect, Layer, Order, Ref } from "effect";
import { vi } from "vitest";
import { ConnectorScheduling } from "#memory/connectorScheduling";
import { SearchSyncScheduler } from "#services/searchSync";
import { bindChatMessageReferences } from "./bind.ts";

const TEST_TIMEOUT = { timeout: 60_000 };

const MESSAGE_ID = "chat-references-message";

const POST_ID = "chat-references-post";

const ARTICLE_URL = "https://example.com/articles/launch-brief";

const ARTICLE_REF = `web:${normalizeLinkUrl(ARTICLE_URL)}`;

const PRICING_URL = "https://example.com/pricing";

const PRICING_REF = `web:${normalizeLinkUrl(PRICING_URL)}`;

const PULL_REQUEST_URL = "https://github.com/reintersect/reintersect/pull/12";

const PULL_REQUEST_REF = "github:pr:reintersect/reintersect#12";

const flags = vi.hoisted(() => ({ extras: true }));

vi.mock("#memory/extrasFlag", async () => {
  const { Effect: EffectRuntime } = await import("effect");

  return { memoryExtrasOn: () => EffectRuntime.succeed(flags.extras) };
});

interface Scheduled {
  readonly linkSyncs: ReadonlyArray<string>;
  readonly writeBacks: ReadonlyArray<string>;
  readonly contexts: ReadonlyArray<ScheduleReferenceContextOptions>;
}

const NOTHING_SCHEDULED: Scheduled = { linkSyncs: [], writeBacks: [], contexts: [] };

class ScheduledWork extends Context.Tag("test/chatReferences/ScheduledWork")<
  ScheduledWork,
  Ref.Ref<Scheduled>
>() {}

const scheduled = () => Effect.void;

const RecordingLayer = Layer.mergeAll(
  Layer.effect(
    ConnectorScheduling,
    Effect.map(ScheduledWork, (work) => ({
      scheduleConnectorMemory: scheduled,
      scheduleConnectorImport: scheduled,
      scheduleMemoryConsolidation: scheduled,
      scheduleConnectorMemoryRetraction: scheduled,
      scheduleConnectorResourceResolve: scheduled,
      scheduleConnectorResourceSync: scheduled,
      scheduleConnectorWriteBack: scheduled,
      scheduleResourceWriteBack: ({ externalRef }: { readonly externalRef: string }) =>
        Ref.update(work, (current) => ({
          ...current,
          writeBacks: [...current.writeBacks, externalRef],
        })),
      scheduleReferenceContext: (options: ScheduleReferenceContextOptions) =>
        Ref.update(work, (current) => ({ ...current, contexts: [...current.contexts, options] })),
      scheduleReferenceContextRefresh: scheduled,
    })),
  ),
  Layer.effect(
    SearchSyncScheduler,
    Effect.map(ScheduledWork, (work) => ({
      scheduleAgentConversationMessagesSync: scheduled,
      schedulePostSync: scheduled,
      schedulePostDecisionSync: scheduled,
      scheduleMemorySync: scheduled,
      scheduleMemoriesSync: scheduled,
      scheduleAssetSync: scheduled,
      scheduleCallTranscriptSync: scheduled,
      scheduleLinkSync: ({ externalRef }: LinkSyncReference) =>
        Ref.update(work, (current) => ({
          ...current,
          linkSyncs: [...current.linkSyncs, externalRef],
        })),
    })),
  ),
).pipe(Layer.provideMerge(Layer.effect(ScheduledWork, Ref.make(NOTHING_SCHEDULED))));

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

const testLayer = () =>
  Layer.mergeAll(
    createAllDbsLayer({ seed: true }),
    IntegrationsStub,
    RecordingLayer,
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

const chip = (url: string): JSONContent => ({
  type: "externalReference",
  attrs: { provider: "web", identifier: normalizeLinkUrl(url), url, title: null },
});

const block = (url: string): JSONContent => ({
  type: "referenceBlock",
  attrs: { provider: "web", identifier: normalizeLinkUrl(url), url, title: null },
});

const HISTORY_AT = new Date("2026-08-04T09:30:00.000Z");

const seedMessage = Effect.fn("test.seedMessage")(function* (
  content: JSONContent,
  createdAt?: Date,
) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPostComment.create({
    data: {
      id: MESSAGE_ID,
      teamId: ALL_HANDS_TEAM_ID,
      postId: null,
      filing: "pending",
      authorId: BRUNO_MEMBER_ID,
      content,
      createdAt,
    },
  });
});

const IMPORT_ID = "chat-references-import";

const importMessage = Effect.fn("test.importMessage")(function* () {
  const db = yield* PrismaService;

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
      id: "chat-references-archive",
      organizationId: REINTERSECT_ORG_ID,
      importId: IMPORT_ID,
      provider: "slack",
      teamId: ALL_HANDS_TEAM_ID,
      sourceChannelId: "C_ENG",
      sourceChannelName: "eng",
      sourceMessageId: "1754299800.000100",
      kind: "message",
      plainText: "Imported",
      createdAt: HISTORY_AT,
      commentId: MESSAGE_ID,
      materializedAt: HISTORY_AT,
    },
  });
});

const fileMessage = Effect.fn("test.fileMessage")(function* () {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.create({
    data: {
      id: POST_ID,
      teamId: ALL_HANDS_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      title: paragraph(),
      content: paragraph(),
      fromChat: true,
    },
  });
  yield* db.teamMessageBoardPostComment.update({
    where: { id: MESSAGE_ID },
    data: { postId: POST_ID, filing: "machine" },
  });
});

const occurrences = Effect.fn("test.occurrences")(function* () {
  const db = yield* PrismaService;

  return yield* db.referenceOccurrence.findMany({
    where: { sourceId: MESSAGE_ID },
    select: {
      externalRef: true,
      form: true,
      position: true,
      sourceKind: true,
      replyId: true,
      postId: true,
      teamId: true,
      authorMemberId: true,
    },
    orderBy: { position: "asc" },
  });
});

const occurrenceTimes = Effect.fn("test.occurrenceTimes")(function* () {
  const db = yield* PrismaService;

  const rows = yield* db.referenceOccurrence.findMany({
    where: { sourceId: MESSAGE_ID },
    select: { externalRef: true, postId: true, createdAt: true },
  });

  return Array.sort(
    Array.map(rows, ({ externalRef, postId, createdAt }) => ({
      externalRef,
      postId,
      createdAt: createdAt.toISOString(),
    })),
    Order.mapInput(
      Order.string,
      ({ externalRef }: { readonly externalRef: string }) => externalRef,
    ),
  );
});

const DEPLOY_URL = "https://deploys.example.com/acme/web/dpl_1";

const seedDeployApp = Effect.gen(function* () {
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

  yield* db.connectorResource.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      provider: "Integration",
      externalRef: `integration:${identifier}`,
      url: DEPLOY_URL,
      title: "Deploy dpl_1",
      description: "Ready in production",
      details: { _tag: "integration", version: 3, access: "granted", revision: 7 },
      syncedAt: new Date(),
    },
  });
  yield* recordAppCircleInvitations([{ installId: install.id, circleId: ALL_HANDS_TEAM_ID }]);

  return {
    installId: install.id,
    deployChip: {
      type: "externalReference",
      attrs: { provider: "integration", identifier, url: DEPLOY_URL, title: null },
    } satisfies JSONContent,
  };
});

const IN_THE_CIRCLE = {
  sourceKind: "reply",
  replyId: MESSAGE_ID,
  postId: null,
  teamId: ALL_HANDS_TEAM_ID,
  authorMemberId: BRUNO_MEMBER_ID,
} as const;

describe("bindChatMessageReferences", () => {
  it.effect(
    "records an unfiled message's links and chips on send, scoped to its circle",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const work = yield* ScheduledWork;

        flags.extras = true;
        yield* seedMessage(
          paragraph(
            plain("Brief: "),
            linked(ARTICLE_URL),
            plain(", work: "),
            linked(PULL_REQUEST_URL),
            plain(", and "),
            chip(PRICING_URL),
          ),
        );

        expect(yield* bindChatMessageReferences(MESSAGE_ID)).toBe(3);
        expect(yield* occurrences()).toStrictEqual([
          { ...IN_THE_CIRCLE, externalRef: PRICING_REF, form: "chip", position: 0 },
          { ...IN_THE_CIRCLE, externalRef: ARTICLE_REF, form: "link", position: 1 },
          { ...IN_THE_CIRCLE, externalRef: PULL_REQUEST_REF, form: "link", position: 2 },
        ]);
        expect(
          yield* db.connectorResource.count({
            where: {
              organizationId: REINTERSECT_ORG_ID,
              externalRef: { in: [ARTICLE_REF, PRICING_REF, PULL_REQUEST_REF] },
            },
          }),
        ).toBe(3);
        expect(yield* db.postResource.count({ where: { externalRef: PULL_REQUEST_REF } })).toBe(0);

        const { linkSyncs, writeBacks } = yield* Ref.get(work);

        expect(Array.sort(linkSyncs, Order.string)).toStrictEqual(
          Array.sort([ARTICLE_REF, PRICING_REF], Order.string),
        );
        expect(writeBacks).toStrictEqual([PULL_REQUEST_REF]);
      }).pipe(Effect.provide(testLayer())),
    TEST_TIMEOUT,
  );

  it.effect(
    "follows an edit without rescheduling unchanged links, and holds write-backs while extras are off",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const work = yield* ScheduledWork;

        flags.extras = false;
        yield* seedMessage(paragraph(linked(ARTICLE_URL), linked(PULL_REQUEST_URL)));
        yield* bindChatMessageReferences(MESSAGE_ID);
        yield* Ref.set(work, NOTHING_SCHEDULED);
        yield* db.teamMessageBoardPostComment.update({
          where: { id: MESSAGE_ID },
          data: { content: paragraph(plain("Just this: "), linked(PULL_REQUEST_URL)) },
        });

        expect(yield* bindChatMessageReferences(MESSAGE_ID)).toBe(1);
        expect(yield* occurrences()).toStrictEqual([
          { ...IN_THE_CIRCLE, externalRef: PULL_REQUEST_REF, form: "link", position: 0 },
        ]);
        expect(yield* Ref.get(work)).toStrictEqual({
          ...NOTHING_SCHEDULED,
          linkSyncs: [ARTICLE_REF],
        });
      }).pipe(Effect.provide(testLayer())),
    TEST_TIMEOUT,
  );

  it.effect(
    "leaves a filed message to its conversation's binder, so nothing binds twice",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        flags.extras = true;
        yield* seedMessage(paragraph(linked(ARTICLE_URL)));
        yield* bindChatMessageReferences(MESSAGE_ID);
        yield* fileMessage();
        yield* db.referenceOccurrence.updateMany({
          where: { replyId: MESSAGE_ID },
          data: { postId: POST_ID },
        });

        expect(yield* bindChatMessageReferences(MESSAGE_ID)).toBe(0);
        expect(yield* occurrences()).toStrictEqual([
          {
            ...IN_THE_CIRCLE,
            postId: POST_ID,
            externalRef: ARTICLE_REF,
            form: "link",
            position: 0,
          },
        ]);
      }).pipe(Effect.provide(testLayer())),
    TEST_TIMEOUT,
  );

  it.effect(
    "records nothing for a reply outside a circle chat, and drops the rows with the message",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedMessage(paragraph(linked(ARTICLE_URL)));
        yield* bindChatMessageReferences(MESSAGE_ID);
        yield* db.teamMessageBoardPostComment.delete({ where: { id: MESSAGE_ID } });

        expect(yield* occurrences()).toStrictEqual([]);
        expect(yield* bindChatMessageReferences(MESSAGE_ID)).toBe(0);

        yield* seedMessage(paragraph(linked(ARTICLE_URL)));
        yield* db.teamMessageBoardPostComment.update({
          where: { id: MESSAGE_ID },
          data: { teamId: null },
        });

        expect(yield* bindChatMessageReferences(MESSAGE_ID)).toBe(0);
        expect(yield* occurrences()).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer())),
    TEST_TIMEOUT,
  );

  it.effect(
    "asks for a why line per block and drops the lines of blocks an edit removed",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const work = yield* ScheduledWork;

        flags.extras = false;
        yield* seedMessage(paragraph(block(ARTICLE_URL), block(PRICING_URL)));
        yield* bindChatMessageReferences(MESSAGE_ID);

        const firstContexts = (yield* Ref.get(work)).contexts;

        yield* db.referenceContext.createMany({
          data: Array.map([ARTICLE_REF, PRICING_REF], (externalRef) => ({
            organizationId: REINTERSECT_ORG_ID,
            postId: null,
            commentId: MESSAGE_ID,
            hostKey: MESSAGE_ID,
            provider: "Web" as const,
            externalRef,
            status: "ready" as const,
            line: "Worth reading before launch.",
          })),
        });
        yield* Ref.set(work, NOTHING_SCHEDULED);
        yield* db.teamMessageBoardPostComment.update({
          where: { id: MESSAGE_ID },
          data: { content: paragraph(block(ARTICLE_URL), linked(PRICING_URL)) },
        });
        yield* bindChatMessageReferences(MESSAGE_ID);

        expect(firstContexts).toStrictEqual([
          { commentId: MESSAGE_ID, externalRef: ARTICLE_REF, postId: null },
          { commentId: MESSAGE_ID, externalRef: PRICING_REF, postId: null },
        ]);
        expect((yield* Ref.get(work)).contexts).toStrictEqual([
          { commentId: MESSAGE_ID, externalRef: ARTICLE_REF, postId: null },
        ]);
        expect(
          yield* db.referenceContext.findMany({
            where: { commentId: MESSAGE_ID },
            select: { externalRef: true },
          }),
        ).toStrictEqual([{ externalRef: ARTICLE_REF }]);
      }).pipe(Effect.provide(testLayer())),
    TEST_TIMEOUT,
  );

  it.effect(
    "tells an app about its references in an unfiled message, with no conversation",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        flags.extras = false;

        const { deployChip, installId } = yield* seedDeployApp;
        const deliveries = db.appDelivery.findMany({
          where: { installId },
          orderBy: { type: "asc" },
          select: { type: true, payload: true },
        });
        const occurrence = {
          reference: expect.objectContaining({
            kind: "deployment",
            externalId: "dpl_1",
            circleId: ALL_HANDS_TEAM_ID,
            conversationId: null,
            replyId: MESSAGE_ID,
          }),
        };

        yield* seedMessage(paragraph(plain("Shipped: "), deployChip));
        yield* bindChatMessageReferences(MESSAGE_ID);
        yield* bindChatMessageReferences(MESSAGE_ID);

        const afterSend = yield* deliveries;

        yield* db.teamMessageBoardPostComment.update({
          where: { id: MESSAGE_ID },
          data: { content: paragraph(plain("Never mind")) },
        });
        yield* bindChatMessageReferences(MESSAGE_ID);

        expect(afterSend).toStrictEqual([{ type: "reference.created", payload: occurrence }]);
        expect(yield* deliveries).toStrictEqual([
          { type: "reference.created", payload: occurrence },
          { type: "reference.removed", payload: occurrence },
        ]);
      }).pipe(Effect.provide(testLayer())),
    TEST_TIMEOUT,
  );

  it.effect(
    "binds an imported message at its own time, with no app events or write-backs",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const work = yield* ScheduledWork;

        flags.extras = true;

        const { deployChip, installId } = yield* seedDeployApp;
        const deployRef = `integration:${deployChip.attrs.identifier}`;
        const atHistory = (externalRef: string) => ({
          externalRef,
          postId: null,
          createdAt: HISTORY_AT.toISOString(),
        });

        yield* seedMessage(
          paragraph(
            plain("Shipped "),
            deployChip,
            plain(" for "),
            linked(PULL_REQUEST_URL),
            plain(", brief: "),
            linked(ARTICLE_URL),
            block(PRICING_URL),
          ),
          HISTORY_AT,
        );
        yield* importMessage();

        expect(yield* bindChatMessageReferences(MESSAGE_ID)).toBe(4);
        expect(yield* occurrenceTimes()).toStrictEqual(
          Array.map(
            Array.sort([ARTICLE_REF, PRICING_REF, PULL_REQUEST_REF, deployRef], Order.string),
            atHistory,
          ),
        );
        expect(yield* db.appDelivery.count({ where: { installId } })).toBe(0);

        const firstRun = yield* Ref.get(work);

        expect(firstRun.writeBacks).toStrictEqual([]);
        expect(Array.sort(firstRun.linkSyncs, Order.string)).toStrictEqual(
          Array.sort([ARTICLE_REF, PRICING_REF], Order.string),
        );
        expect(firstRun.contexts).toStrictEqual([
          { commentId: MESSAGE_ID, externalRef: PRICING_REF, postId: null },
        ]);

        yield* Ref.set(work, NOTHING_SCHEDULED);
        yield* db.teamMessageBoardPostComment.update({
          where: { id: MESSAGE_ID },
          data: { content: paragraph(linked(ARTICLE_URL)) },
        });

        expect(yield* bindChatMessageReferences(MESSAGE_ID)).toBe(1);
        expect(yield* occurrenceTimes()).toStrictEqual([atHistory(ARTICLE_REF)]);
        expect(yield* db.appDelivery.count({ where: { installId } })).toBe(0);
        expect((yield* Ref.get(work)).writeBacks).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer())),
    TEST_TIMEOUT,
  );

  it.effect(
    "leaves a filed imported message to its conversation's binder",
    () =>
      Effect.gen(function* () {
        yield* seedMessage(paragraph(linked(PULL_REQUEST_URL)), HISTORY_AT);
        yield* importMessage();
        yield* fileMessage();

        expect(yield* bindChatMessageReferences(MESSAGE_ID)).toBe(0);
        expect(yield* occurrenceTimes()).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer())),
    TEST_TIMEOUT,
  );
});

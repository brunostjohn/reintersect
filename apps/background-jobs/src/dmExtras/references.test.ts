import type { JSONContent } from "@tiptap/core";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { normalizeLinkUrl } from "@reintersect/effect/links";
import { ExternalReferenceDisconnected } from "@reintersect/effect/schema";
import {
  ConnectorResources,
  GranolaClient,
  WorkspaceIntegrations,
} from "@reintersect/effect/services";
import {
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Effect, Layer } from "effect";
import { ConnectorScheduling } from "#memory/connectorScheduling";
import { bindDirectMessageReferences } from "./references.ts";

const TEST_TIMEOUT = { timeout: 60_000 };

const MESSAGE_ID = "dm-references-message";

const ARTICLE_URL = "https://example.com/articles/launch-brief";

const ARTICLE_REF = `web:${normalizeLinkUrl(ARTICLE_URL)}`;

const PRICING_URL = "https://example.com/pricing";

const PRICING_REF = `web:${normalizeLinkUrl(PRICING_URL)}`;

const PULL_REQUEST_URL = "https://github.com/reintersect/reintersect/pull/12";

const PULL_REQUEST_REF = "github:pr:reintersect/reintersect#12";

const scheduled = () => Effect.void;

const SchedulingStub = Layer.succeed(ConnectorScheduling, {
  scheduleConnectorMemory: scheduled,
  scheduleConnectorImport: scheduled,
  scheduleMemoryConsolidation: scheduled,
  scheduleConnectorMemoryRetraction: scheduled,
  scheduleConnectorResourceResolve: scheduled,
  scheduleConnectorResourceSync: scheduled,
  scheduleConnectorWriteBack: scheduled,
  scheduleResourceWriteBack: scheduled,
  scheduleReferenceContext: scheduled,
  scheduleReferenceContextRefresh: scheduled,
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

const testLayer = () =>
  Layer.mergeAll(
    createAllDbsLayer({ seed: true }),
    IntegrationsStub,
    SchedulingStub,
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

const HISTORY_AT = new Date("2026-08-04T09:30:00.000Z");

const IMPORT_ID = "dm-references-import";

interface SeedMessageOptions {
  readonly content: JSONContent;
  readonly kind?: "message" | "call";
  readonly createdAt?: Date;
}

const seedMessage = Effect.fn("test.seedMessage")(function* ({
  content,
  kind = "message",
  createdAt,
}: SeedMessageOptions) {
  const db = yield* PrismaService;

  yield* db.memberChatMessage.create({
    data: {
      id: MESSAGE_ID,
      fromMemberId: BRUNO_MEMBER_ID,
      toMemberId: FABIA_MEMBER_ID,
      kind,
      content,
      createdAt,
    },
  });
});

const editMessage = Effect.fn("test.editMessage")(function* (content: JSONContent) {
  const db = yield* PrismaService;

  yield* db.memberChatMessage.update({ where: { id: MESSAGE_ID }, data: { content } });
});

const occurrences = Effect.fn("test.occurrences")(function* () {
  const db = yield* PrismaService;

  return yield* db.referenceOccurrence.findMany({
    where: { sourceKind: "direct_message" },
    select: {
      organizationId: true,
      externalRef: true,
      provider: true,
      form: true,
      position: true,
      sourceId: true,
      directMessageId: true,
      authorMemberId: true,
      postId: true,
      replyId: true,
      agentConversationId: true,
      teamBookmarkId: true,
    },
    orderBy: { position: "asc" },
  });
});

const FROM_THIS_MESSAGE = {
  organizationId: REINTERSECT_ORG_ID,
  sourceId: MESSAGE_ID,
  directMessageId: MESSAGE_ID,
  authorMemberId: BRUNO_MEMBER_ID,
  postId: null,
  replyId: null,
  agentConversationId: null,
  teamBookmarkId: null,
};

describe("bindDirectMessageReferences", () => {
  it.effect(
    "records the links and chips of a direct message against that message and nothing else",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedMessage({
          content: paragraph(
            plain("The brief is at "),
            linked(ARTICLE_URL),
            plain(" and the work is in "),
            linked(PULL_REQUEST_URL),
            plain(" next to "),
            chip(PRICING_URL),
          ),
        });

        const bound = yield* bindDirectMessageReferences(MESSAGE_ID);

        expect(bound).toBe(3);
        expect(yield* occurrences()).toStrictEqual([
          {
            ...FROM_THIS_MESSAGE,
            externalRef: PRICING_REF,
            provider: "Web",
            form: "chip",
            position: 0,
          },
          {
            ...FROM_THIS_MESSAGE,
            externalRef: ARTICLE_REF,
            provider: "Web",
            form: "link",
            position: 1,
          },
          {
            ...FROM_THIS_MESSAGE,
            externalRef: PULL_REQUEST_REF,
            provider: "Github",
            form: "link",
            position: 2,
          },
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
      }).pipe(Effect.provide(testLayer())),
    TEST_TIMEOUT,
  );

  it.effect(
    "follows an edit and writes the same rows when it runs twice",
    () =>
      Effect.gen(function* () {
        yield* seedMessage({ content: paragraph(linked(ARTICLE_URL), linked(PRICING_URL)) });
        yield* bindDirectMessageReferences(MESSAGE_ID);
        yield* bindDirectMessageReferences(MESSAGE_ID);

        const first = yield* occurrences();

        yield* editMessage(paragraph(plain("Only this one now: "), linked(PRICING_URL)));

        const bound = yield* bindDirectMessageReferences(MESSAGE_ID);

        expect(first.map(({ externalRef }) => externalRef)).toStrictEqual([
          ARTICLE_REF,
          PRICING_REF,
        ]);
        expect(bound).toBe(1);
        expect(yield* occurrences()).toStrictEqual([
          {
            ...FROM_THIS_MESSAGE,
            externalRef: PRICING_REF,
            provider: "Web",
            form: "link",
            position: 0,
          },
        ]);

        yield* editMessage(paragraph(plain("No link any more.")));

        expect(yield* bindDirectMessageReferences(MESSAGE_ID)).toBe(0);
        expect(yield* occurrences()).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer())),
    TEST_TIMEOUT,
  );

  it.effect(
    "drops the rows with the message, and records nothing for a call card or a missing message",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedMessage({ content: paragraph(linked(ARTICLE_URL)) });
        yield* bindDirectMessageReferences(MESSAGE_ID);
        yield* db.memberChatMessage.delete({ where: { id: MESSAGE_ID } });

        expect(yield* occurrences()).toStrictEqual([]);
        expect(yield* bindDirectMessageReferences(MESSAGE_ID)).toBe(0);

        yield* seedMessage({ content: paragraph(linked(ARTICLE_URL)), kind: "call" });

        expect(yield* bindDirectMessageReferences(MESSAGE_ID)).toBe(0);
        expect(yield* occurrences()).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer())),
    TEST_TIMEOUT,
  );

  it.effect(
    "dates an imported message's references at the message's own time",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const times = db.referenceOccurrence
          .findMany({
            where: { sourceKind: "direct_message", sourceId: MESSAGE_ID },
            select: { createdAt: true },
          })
          .pipe(Effect.map((rows) => rows.map(({ createdAt }) => createdAt.toISOString())));

        yield* seedMessage({
          content: paragraph(linked(ARTICLE_URL), linked(PULL_REQUEST_URL)),
          createdAt: HISTORY_AT,
        });
        yield* db.chatImport.create({
          data: {
            id: IMPORT_ID,
            organizationId: REINTERSECT_ORG_ID,
            provider: "slack",
            source: "export",
          },
        });
        yield* db.chatImportDirectMessage.create({
          data: {
            id: "dm-references-imported",
            importId: IMPORT_ID,
            sourceDmId: "D_BRUNO_FABIA",
            fromSourceUserId: "U_BRUNO",
            toSourceUserId: "U_FABIA",
            sourceMessageId: "1754299800.000100",
            plainText: "Imported",
            reactions: [],
            createdAt: HISTORY_AT,
            materializedMessageId: MESSAGE_ID,
            materializedAt: HISTORY_AT,
          },
        });

        expect(yield* bindDirectMessageReferences(MESSAGE_ID)).toBe(2);
        expect(yield* bindDirectMessageReferences(MESSAGE_ID)).toBe(2);
        expect(yield* times).toStrictEqual([HISTORY_AT.toISOString(), HISTORY_AT.toISOString()]);

        yield* db.chatImportDirectMessage.delete({ where: { id: "dm-references-imported" } });
        yield* db.referenceOccurrence.deleteMany({ where: { sourceId: MESSAGE_ID } });
        yield* bindDirectMessageReferences(MESSAGE_ID);

        const liveTimes = yield* times;

        expect(liveTimes).toHaveLength(2);
        expect(Array.every(liveTimes, (createdAt) => createdAt !== HISTORY_AT.toISOString())).toBe(
          true,
        );
      }).pipe(Effect.provide(testLayer())),
    TEST_TIMEOUT,
  );
});

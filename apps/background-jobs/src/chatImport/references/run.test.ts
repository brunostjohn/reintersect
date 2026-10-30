import type { JSONContent } from "@tiptap/core";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { ALL_HANDS_LAUNCH_RETRO_POST_ID, PrismaService } from "@reintersect/database";
import { normalizeLinkUrl } from "@reintersect/effect/links";
import { ExternalReferenceDisconnected } from "@reintersect/effect/schema";
import {
  ConnectorResources,
  GranolaClient,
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
import { Array, Context, Effect, Layer, Option, Order, Ref } from "effect";
import { vi } from "vitest";
import { bindImportReferencesPage, skipFailedReferencesPage } from "#chatImport/references/run";
import { ChatImportSchedulingRecorder, ChatImportSchedulingTest } from "#chatImport/scheduling";
import { ConnectorScheduling } from "#memory/connectorScheduling";
import { SearchSyncScheduler } from "#services/searchSync";

const TEST_TIMEOUT = { timeout: 60_000 };

const IMPORT_ID = "references-import";

const POST_ID = "references-imported-conversation";

const ARTICLE_URL = "https://example.com/articles/launch-brief";

const ARTICLE_REF = `web:${normalizeLinkUrl(ARTICLE_URL)}`;

const PULL_REQUEST_URL = "https://github.com/reintersect/reintersect/pull/12";

const PULL_REQUEST_REF = "github:pr:reintersect/reintersect#12";

const RETRO_URL = `${appUrl}/circles/all-hands/conversation/${ALL_HANDS_LAUNCH_RETRO_POST_ID}`;

const HISTORY_AT = new Date("2026-08-04T09:30:00.000Z");

const MINUTE_MS = 60_000;

const at = (minutes: number) => new Date(HISTORY_AT.getTime() + minutes * MINUTE_MS);

vi.mock("#memory/extrasFlag", async () => {
  const { Effect: EffectRuntime } = await import("effect");

  return { memoryExtrasOn: () => EffectRuntime.succeed(true) };
});

const scheduled = () => Effect.void;

class WriteBacks extends Context.Tag("test/chatImportReferences/WriteBacks")<
  WriteBacks,
  Ref.Ref<ReadonlyArray<string>>
>() {}

const SchedulingStub = Layer.mergeAll(
  Layer.effect(
    ConnectorScheduling,
    Effect.map(WriteBacks, (writeBacks) => ({
      scheduleConnectorMemory: scheduled,
      scheduleConnectorImport: scheduled,
      scheduleMemoryConsolidation: scheduled,
      scheduleConnectorMemoryRetraction: scheduled,
      scheduleConnectorResourceResolve: scheduled,
      scheduleConnectorResourceSync: scheduled,
      scheduleConnectorWriteBack: scheduled,
      scheduleResourceWriteBack: ({ externalRef }: { readonly externalRef: string }) =>
        Ref.update(writeBacks, Array.append(externalRef)),
      scheduleReferenceContext: scheduled,
      scheduleReferenceContextRefresh: scheduled,
    })),
  ),
  Layer.succeed(SearchSyncScheduler, {
    scheduleAgentConversationMessagesSync: scheduled,
    schedulePostSync: scheduled,
    schedulePostDecisionSync: scheduled,
    scheduleMemorySync: scheduled,
    scheduleMemoriesSync: scheduled,
    scheduleAssetSync: scheduled,
    scheduleCallTranscriptSync: scheduled,
    scheduleLinkSync: scheduled,
  }),
).pipe(Layer.provideMerge(Layer.effect(WriteBacks, Ref.make<ReadonlyArray<string>>([]))));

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
    ChatImportSchedulingTest,
    GranolaClient.Default.pipe(Layer.provide(FetchHttpClient.layer)),
  );

const linkedText = (...hrefs: ReadonlyArray<string>): JSONContent => ({
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: Array.map(hrefs, (href) => ({
        type: "text",
        text: `${href} `,
        marks: [{ type: "link", attrs: { href } }],
      })),
    },
  ],
});

const seedImport = Effect.fn("test.seedImport")(function* () {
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
});

interface ImportedComment {
  readonly archiveId: string;
  readonly commentId: string;
  readonly hrefs: ReadonlyArray<string>;
  readonly minute: number;
  readonly filed: boolean;
  readonly uploadStaged?: boolean;
}

const IMPORTED_COMMENTS: ReadonlyArray<ImportedComment> = [
  {
    archiveId: "references-archive-1",
    commentId: "references-comment-1",
    hrefs: [PULL_REQUEST_URL],
    minute: 0,
    filed: true,
  },
  {
    archiveId: "references-archive-2",
    commentId: "references-comment-2",
    hrefs: [ARTICLE_URL, RETRO_URL],
    minute: 1,
    filed: true,
  },
  {
    archiveId: "references-archive-3",
    commentId: "references-comment-3",
    hrefs: [ARTICLE_URL],
    minute: 2,
    filed: false,
  },
  {
    archiveId: "references-archive-4",
    commentId: "references-comment-staged",
    hrefs: [PULL_REQUEST_URL],
    minute: 3,
    filed: false,
    uploadStaged: true,
  },
];

const archiveRow = (id: string, minute: number) => ({
  id,
  organizationId: REINTERSECT_ORG_ID,
  importId: IMPORT_ID,
  provider: "slack" as const,
  teamId: ALL_HANDS_TEAM_ID,
  sourceChannelId: "C_ENG",
  sourceChannelName: "eng",
  sourceMessageId: id,
  kind: "message" as const,
  plainText: id,
  createdAt: at(minute),
});

const seedCircleHistory = Effect.fn("test.seedCircleHistory")(function* () {
  const db = yield* PrismaService;

  yield* seedImport();
  yield* db.teamMessageBoardPost.create({
    data: {
      id: POST_ID,
      teamId: ALL_HANDS_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      title: linkedText(),
      content: linkedText(),
      fromChat: true,
    },
  });
  yield* db.teamMessageBoardPostComment.createMany({
    data: Array.map(IMPORTED_COMMENTS, ({ commentId, hrefs, minute, filed, uploadStaged }) => ({
      id: commentId,
      teamId: ALL_HANDS_TEAM_ID,
      postId: filed ? POST_ID : null,
      filing: "machine" as const,
      authorId: BRUNO_MEMBER_ID,
      content: linkedText(...hrefs),
      createdAt: at(minute),
      uploadStaged: uploadStaged ?? false,
    })),
  });
  yield* db.chatArchiveMessage.createMany({
    data: [
      archiveRow("references-archive-0", -1),
      ...Array.map(IMPORTED_COMMENTS, ({ archiveId, commentId, minute }) => ({
        ...archiveRow(archiveId, minute),
        commentId,
        materializedAt: new Date(),
      })),
    ],
  });
});

const IMPORTED_COMMENT_SOURCES = {
  sourceKind: "reply" as const,
  sourceId: { in: Array.map(IMPORTED_COMMENTS, ({ commentId }) => commentId) },
};

const circleOccurrences = Effect.fn("test.circleOccurrences")(function* () {
  const db = yield* PrismaService;

  const rows = yield* db.referenceOccurrence.findMany({
    where: { ...IMPORTED_COMMENT_SOURCES, provider: { not: "Reintersect" } },
    select: { sourceId: true, externalRef: true, postId: true, createdAt: true },
  });

  return Array.sort(
    Array.map(rows, ({ createdAt, ...row }) => ({ ...row, createdAt: createdAt.toISOString() })),
    Order.mapInput(
      Order.string,
      ({ sourceId, externalRef }: { readonly sourceId: string; readonly externalRef: string }) =>
        `${sourceId} ${externalRef}`,
    ),
  );
});

interface ImportedDm {
  readonly rowId: string;
  readonly messageId: string | null;
  readonly hrefs: ReadonlyArray<string>;
  readonly minute: number;
  readonly kind?: "message" | "call";
  readonly uploadStaged?: boolean;
}

const IMPORTED_DMS: ReadonlyArray<ImportedDm> = [
  {
    rowId: "references-dm-1",
    messageId: "references-dm-message-1",
    hrefs: [PULL_REQUEST_URL],
    minute: 0,
  },
  {
    rowId: "references-dm-2",
    messageId: "references-dm-message-2",
    hrefs: [ARTICLE_URL],
    minute: 1,
  },
  {
    rowId: "references-dm-3",
    messageId: "references-dm-call",
    hrefs: [ARTICLE_URL],
    minute: 2,
    kind: "call",
  },
  {
    rowId: "references-dm-4",
    messageId: "references-dm-staged",
    hrefs: [ARTICLE_URL],
    minute: 3,
    uploadStaged: true,
  },
  { rowId: "references-dm-5", messageId: null, hrefs: [ARTICLE_URL], minute: 4 },
];

const seedDmHistory = Effect.fn("test.seedDmHistory")(function* () {
  const db = yield* PrismaService;

  const materialized = Array.filterMap(IMPORTED_DMS, (dm) =>
    Option.map(Option.fromNullable(dm.messageId), (messageId) => ({ ...dm, messageId })),
  );

  yield* seedImport();
  yield* db.memberChatMessage.createMany({
    data: Array.map(materialized, ({ messageId, hrefs, minute, kind, uploadStaged }) => ({
      id: messageId,
      fromMemberId: BRUNO_MEMBER_ID,
      toMemberId: FABIA_MEMBER_ID,
      kind: kind ?? "message",
      content: linkedText(...hrefs),
      createdAt: at(minute),
      uploadStaged: uploadStaged ?? false,
    })),
  });
  yield* db.chatImportDirectMessage.createMany({
    data: Array.map(IMPORTED_DMS, ({ rowId, messageId, minute }) => ({
      id: rowId,
      importId: IMPORT_ID,
      sourceDmId: "D_BRUNO_FABIA",
      fromSourceUserId: "U_BRUNO",
      toSourceUserId: "U_FABIA",
      sourceMessageId: rowId,
      plainText: rowId,
      reactions: [],
      createdAt: at(minute),
      materializedMessageId: messageId,
      materializedAt: messageId === null ? null : new Date(),
    })),
  });
});

const IMPORTED_DM_SOURCES = {
  sourceKind: "direct_message" as const,
  sourceId: {
    in: Array.filterMap(IMPORTED_DMS, ({ messageId }) => Option.fromNullable(messageId)),
  },
};

const dmOccurrences = Effect.fn("test.dmOccurrences")(function* () {
  const db = yield* PrismaService;

  const rows = yield* db.referenceOccurrence.findMany({
    where: IMPORTED_DM_SOURCES,
    select: { directMessageId: true, externalRef: true, createdAt: true },
  });

  return Array.sort(
    Array.map(rows, ({ createdAt, ...row }) => ({ ...row, createdAt: createdAt.toISOString() })),
    Order.mapInput(
      Order.string,
      ({ externalRef }: { readonly externalRef: string }) => externalRef,
    ),
  );
});

const recorded = Effect.flatMap(ChatImportSchedulingRecorder, Ref.get);

describe("bindImportReferencesPage", () => {
  it.effect(
    "binds a page of imported circle messages in their conversations and continues after its last row",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedCircleHistory();

        const first = yield* bindImportReferencesPage({
          importId: IMPORT_ID,
          source: "circle",
          pageSize: 2,
        });

        expect(first).toStrictEqual(Option.some("references-archive-2"));
        expect(yield* recorded).toStrictEqual([
          {
            job: "bindReferences",
            importId: IMPORT_ID,
            source: "circle",
            cursor: "references-archive-2",
          },
        ]);
        expect(yield* circleOccurrences()).toStrictEqual([
          {
            sourceId: "references-comment-1",
            externalRef: PULL_REQUEST_REF,
            postId: POST_ID,
            createdAt: at(0).toISOString(),
          },
          {
            sourceId: "references-comment-2",
            externalRef: ARTICLE_REF,
            postId: POST_ID,
            createdAt: at(1).toISOString(),
          },
        ]);
        expect(
          yield* db.postLink.findMany({
            where: { fromPostId: POST_ID, kind: "mention" },
            select: { toPostId: true },
          }),
        ).toStrictEqual([{ toPostId: ALL_HANDS_LAUNCH_RETRO_POST_ID }]);
        expect(
          yield* db.postResource.findMany({
            where: { postId: POST_ID },
            select: { externalRef: true, boundBy: true },
          }),
        ).toStrictEqual([{ externalRef: PULL_REQUEST_REF, boundBy: "post" }]);

        const last = yield* bindImportReferencesPage({
          importId: IMPORT_ID,
          source: "circle",
          cursor: "references-archive-2",
          pageSize: 2,
        });

        expect(last).toStrictEqual(Option.none());
        expect(yield* recorded).toHaveLength(1);
        expect(yield* circleOccurrences()).toStrictEqual([
          {
            sourceId: "references-comment-1",
            externalRef: PULL_REQUEST_REF,
            postId: POST_ID,
            createdAt: at(0).toISOString(),
          },
          {
            sourceId: "references-comment-2",
            externalRef: ARTICLE_REF,
            postId: POST_ID,
            createdAt: at(1).toISOString(),
          },
          {
            sourceId: "references-comment-3",
            externalRef: ARTICLE_REF,
            postId: null,
            createdAt: at(2).toISOString(),
          },
        ]);
        expect(
          yield* db.referenceOccurrence.count({ where: { replyId: "references-comment-staged" } }),
        ).toBe(0);

        const before = yield* db.referenceOccurrence.count({ where: IMPORTED_COMMENT_SOURCES });

        yield* bindImportReferencesPage({ importId: IMPORT_ID, source: "circle", pageSize: 2 });

        expect(yield* db.referenceOccurrence.count({ where: IMPORTED_COMMENT_SOURCES })).toBe(
          before,
        );
        expect(yield* db.postLink.count({ where: { fromPostId: POST_ID } })).toBe(1);
        expect(yield* Effect.flatMap(WriteBacks, Ref.get)).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer())),
    TEST_TIMEOUT,
  );

  it.effect(
    "binds a page of imported direct messages at their own times and stops on a short page",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedDmHistory();

        const first = yield* bindImportReferencesPage({
          importId: IMPORT_ID,
          source: "dm",
          pageSize: 2,
        });

        expect(first).toStrictEqual(Option.some("references-dm-2"));
        expect(yield* recorded).toStrictEqual([
          { job: "bindReferences", importId: IMPORT_ID, source: "dm", cursor: "references-dm-2" },
        ]);
        expect(yield* dmOccurrences()).toStrictEqual(
          Array.sort(
            [
              {
                directMessageId: "references-dm-message-1",
                externalRef: PULL_REQUEST_REF,
                createdAt: at(0).toISOString(),
              },
              {
                directMessageId: "references-dm-message-2",
                externalRef: ARTICLE_REF,
                createdAt: at(1).toISOString(),
              },
            ],
            Order.mapInput(
              Order.string,
              ({ externalRef }: { readonly externalRef: string }) => externalRef,
            ),
          ),
        );

        const last = yield* bindImportReferencesPage({
          importId: IMPORT_ID,
          source: "dm",
          cursor: "references-dm-2",
          pageSize: 2,
        });

        expect(last).toStrictEqual(Option.none());
        expect(yield* recorded).toHaveLength(1);

        yield* bindImportReferencesPage({ importId: IMPORT_ID, source: "dm", pageSize: 2 });

        expect(yield* db.referenceOccurrence.count({ where: IMPORTED_DM_SOURCES })).toBe(2);
      }).pipe(Effect.provide(testLayer())),
    TEST_TIMEOUT,
  );

  it.effect(
    "moves past a page that failed for good without binding it",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedCircleHistory();

        const next = yield* skipFailedReferencesPage({
          importId: IMPORT_ID,
          source: "circle",
          pageSize: 2,
        });

        expect(next).toStrictEqual(Option.some("references-archive-2"));
        expect(yield* recorded).toStrictEqual([
          {
            job: "bindReferences",
            importId: IMPORT_ID,
            source: "circle",
            cursor: "references-archive-2",
          },
        ]);
        expect(yield* db.referenceOccurrence.count({ where: IMPORTED_COMMENT_SOURCES })).toBe(0);
      }).pipe(Effect.provide(testLayer())),
    TEST_TIMEOUT,
  );
});

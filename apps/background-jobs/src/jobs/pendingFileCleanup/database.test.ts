import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  ModelProvider,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect } from "effect";
import { makePendingFileCleanupDatabase } from "./database";

const CUTOFF = new Date("2999-01-01T00:00:00.000Z");
const EMPTY_DOCUMENT = { type: "doc", content: [] } as PrismaJson.TiptapDocument;

const seedConversation = Effect.gen(function* () {
  const db = yield* PrismaService;

  const conversationId = createId();
  yield* db.memberAgentConversation.create({
    data: {
      id: conversationId,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      title: "Pruning candidates",
      modelProvider: ModelProvider.OpenAICodex,
      modelId: "gpt-5.5",
    },
  });

  return conversationId;
});

const seedAttachment = Effect.fn("test.seedAttachment")(function* (conversationId: string) {
  const db = yield* PrismaService;

  const id = createId();
  yield* db.fileUpload.create({
    data: {
      id,
      fileName: `${id}.png`,
      mimeType: "image/png",
      fileSize: 24,
      memberId: BRUNO_MEMBER_ID,
      uploadLocation: null,
      bucket: "attachments",
      objectUrl: `${REINTERSECT_ORG_ID}/${conversationId}/${id}.png`,
      status: "Uploaded",
      agentAttachmentSource: "Picker",
    },
  });

  return id;
});

interface SeedQueuedMessageOptions {
  readonly attachmentIds: ReadonlyArray<string>;
  readonly conversationId: string;
  readonly status: "Pending" | "Claimed" | "Consumed";
}

const seedQueuedMessage = Effect.fn("test.seedQueuedMessage")(function* ({
  attachmentIds,
  conversationId,
  status,
}: SeedQueuedMessageOptions) {
  const db = yield* PrismaService;

  yield* db.memberAgentConversationQueuedMessage.create({
    data: {
      id: createId(),
      conversationId,
      authorId: BRUNO_MEMBER_ID,
      kind: "Queued",
      status,
      content: EMPTY_DOCUMENT,
      position: "a1",
      attachmentIds: [...attachmentIds],
    },
  });
});

const loadCleanupRecord = Effect.fn("test.loadCleanupRecord")(function* (fileId: string) {
  const db = yield* PrismaService;

  return yield* db.fileUpload.findUniqueOrThrow({
    where: { id: fileId },
    include: {
      agentConversationAttachment: { select: { id: true } },
      member: { select: { organizationId: true } },
    },
  });
});

describe("makePendingFileCleanupDatabase.loadFiles", () => {
  it.effect(
    "returns an unattached agent attachment that no queued message references",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const conversationId = yield* seedConversation;
        const fileId = yield* seedAttachment(conversationId);

        const files = yield* makePendingFileCleanupDatabase(db).loadFiles(CUTOFF);

        expect(files.map((file) => file.id)).toContain(fileId);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "omits an attachment a pending queued message still references",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const conversationId = yield* seedConversation;
        const queuedFileId = yield* seedAttachment(conversationId);
        const looseFileId = yield* seedAttachment(conversationId);
        yield* seedQueuedMessage({
          attachmentIds: [queuedFileId],
          conversationId,
          status: "Pending",
        });

        const files = yield* makePendingFileCleanupDatabase(db).loadFiles(CUTOFF);
        const ids = files.map((file) => file.id);

        expect(ids).not.toContain(queuedFileId);
        expect(ids).toContain(looseFileId);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "omits an attachment a claimed queued message still references",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const conversationId = yield* seedConversation;
        const queuedFileId = yield* seedAttachment(conversationId);
        yield* seedQueuedMessage({
          attachmentIds: [queuedFileId],
          conversationId,
          status: "Claimed",
        });

        const files = yield* makePendingFileCleanupDatabase(db).loadFiles(CUTOFF);

        expect(files.map((file) => file.id)).not.toContain(queuedFileId);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "returns an attachment only a consumed queued message references",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const conversationId = yield* seedConversation;
        const consumedFileId = yield* seedAttachment(conversationId);
        yield* seedQueuedMessage({
          attachmentIds: [consumedFileId],
          conversationId,
          status: "Consumed",
        });

        const files = yield* makePendingFileCleanupDatabase(db).loadFiles(CUTOFF);

        expect(files.map((file) => file.id)).toContain(consumedFileId);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("makePendingFileCleanupDatabase.claimFile", () => {
  it.effect(
    "refuses an attachment a pending queued message still references",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const conversationId = yield* seedConversation;
        const fileId = yield* seedAttachment(conversationId);
        yield* seedQueuedMessage({ attachmentIds: [fileId], conversationId, status: "Pending" });
        const file = yield* loadCleanupRecord(fileId);

        const claimed = yield* makePendingFileCleanupDatabase(db).claimFile({
          cutoff: CUTOFF,
          file,
        });

        expect(claimed).toBe(false);
        expect((yield* loadCleanupRecord(fileId)).status).toBe("Uploaded");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "claims an unreferenced attachment and marks it for deletion",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const conversationId = yield* seedConversation;
        const fileId = yield* seedAttachment(conversationId);
        const file = yield* loadCleanupRecord(fileId);

        const claimed = yield* makePendingFileCleanupDatabase(db).claimFile({
          cutoff: CUTOFF,
          file,
        });

        expect(claimed).toBe(true);
        expect((yield* loadCleanupRecord(fileId)).status).toBe("MarkedForDeletion");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { messageClientMutators } from "@reintersect/zero/mutations";
import { Effect, Exit, Option } from "effect";
import {
  createContentWithFile,
  createContentWithFileAndImage,
  createContentWithImage,
  createFileUpload,
  createServerTestLayer,
  emptyContent,
  expectParseError,
  filePlaceholderContent,
  MockConfigProvider,
  runMutator,
  validParagraphContent,
} from "#__test__/index";
import { messageServerMutators } from "#mutations/server/message";

const ctx = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

describe("[zero.server] message.edit", () => {
  it.effect(
    "should fail with invalid CUID for id",
    Effect.fn(
      function* () {
        const result = yield* runMutator(messageServerMutators.edit, {
          args: {
            id: "not-a-valid-cuid",
            content: validParagraphContent,
          },
          ctx,
        }).pipe(Effect.exit);

        expectParseError(result, "Invalid cuid2 ID");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should fail with ParseError for empty content",
    Effect.fn(
      function* () {
        const id = createId();

        // Create a message first so the edit has a valid target
        yield* runMutator(messageClientMutators.create, {
          args: {
            id,
            content: validParagraphContent,
            toMemberId: FABIA_MEMBER_ID,
            createdAt: Date.now(),
            conversationId: createId(),
            reverseConversationId: createId(),
          },
          ctx,
        });

        const result = yield* runMutator(messageServerMutators.edit, {
          args: { id, content: emptyContent },
          ctx,
        }).pipe(Effect.exit);

        expectParseError(result, "Content is empty");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should fail with ParseError for content with placeholder nodes",
    Effect.fn(
      function* () {
        const id = createId();

        yield* runMutator(messageClientMutators.create, {
          args: {
            id,
            content: validParagraphContent,
            toMemberId: FABIA_MEMBER_ID,
            createdAt: Date.now(),
            conversationId: createId(),
            reverseConversationId: createId(),
          },
          ctx,
        });

        const result = yield* runMutator(messageServerMutators.edit, {
          args: { id, content: filePlaceholderContent },
          ctx,
        }).pipe(Effect.exit);

        expectParseError(result, "Content has placeholder nodes");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should successfully edit a message with valid content",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = createId();

        yield* runMutator(messageClientMutators.create, {
          args: {
            id,
            content: validParagraphContent,
            toMemberId: FABIA_MEMBER_ID,
            createdAt: Date.now(),
            conversationId: createId(),
            reverseConversationId: createId(),
          },
          ctx,
        });

        const updatedContent = {
          type: "doc" as const,
          content: [{ type: "paragraph", content: [{ type: "text", text: "Edited via server" }] }],
        };

        const result = yield* runMutator(messageServerMutators.edit, {
          args: { id, content: updatedContent },
          ctx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const edited = yield* db.memberChatMessage
          .findFirst({ where: { id } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(edited.content).toEqual(updatedContent);
        expect(edited.editedAt).not.toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] message.edit — file uploads", () => {
  it.effect(
    "should associate a file when editing a text-only message to include a file",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = createId();
        const file = yield* createFileUpload();

        yield* runMutator(messageClientMutators.create, {
          args: {
            id,
            content: validParagraphContent,
            toMemberId: FABIA_MEMBER_ID,
            createdAt: Date.now(),
            conversationId: createId(),
            reverseConversationId: createId(),
          },
          ctx,
        });

        const result = yield* runMutator(messageServerMutators.edit, {
          args: { id, content: createContentWithFile(file.id) },
          ctx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const updated = yield* db.fileUpload.findUnique({ where: { id: file.id } });
        expect(updated?.uploadLocation).toBe("Message");
        expect(updated?.locationId).toBe(id);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should associate an image when editing a text-only message to include an image",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = createId();
        const image = yield* createFileUpload({ mimeType: "image/png", fileName: "photo.png" });

        yield* runMutator(messageClientMutators.create, {
          args: {
            id,
            content: validParagraphContent,
            toMemberId: FABIA_MEMBER_ID,
            createdAt: Date.now(),
            conversationId: createId(),
            reverseConversationId: createId(),
          },
          ctx,
        });

        const result = yield* runMutator(messageServerMutators.edit, {
          args: { id, content: createContentWithImage(image.id) },
          ctx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const updated = yield* db.fileUpload.findUnique({ where: { id: image.id } });
        expect(updated?.uploadLocation).toBe("Message");
        expect(updated?.locationId).toBe(id);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should associate both file and image when editing a text-only message",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = createId();
        const file = yield* createFileUpload();
        const image = yield* createFileUpload({ mimeType: "image/png", fileName: "photo.png" });

        yield* runMutator(messageClientMutators.create, {
          args: {
            id,
            content: validParagraphContent,
            toMemberId: FABIA_MEMBER_ID,
            createdAt: Date.now(),
            conversationId: createId(),
            reverseConversationId: createId(),
          },
          ctx,
        });

        const result = yield* runMutator(messageServerMutators.edit, {
          args: { id, content: createContentWithFileAndImage(file.id, image.id) },
          ctx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const updatedFile = yield* db.fileUpload.findUnique({ where: { id: file.id } });
        const updatedImage = yield* db.fileUpload.findUnique({ where: { id: image.id } });
        expect(updatedFile?.uploadLocation).toBe("Message");
        expect(updatedFile?.locationId).toBe(id);
        expect(updatedImage?.uploadLocation).toBe("Message");
        expect(updatedImage?.locationId).toBe(id);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should mark file for deletion when editing to remove the file",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = createId();
        const file = yield* createFileUpload();

        // Create message with a file
        yield* runMutator(messageServerMutators.create, {
          args: {
            id,
            content: createContentWithFile(file.id),
            toMemberId: FABIA_MEMBER_ID,
            createdAt: Date.now(),
            conversationId: createId(),
            reverseConversationId: createId(),
          },
          ctx,
        });

        // Verify file is associated
        const before = yield* db.fileUpload.findUnique({ where: { id: file.id } });
        expect(before?.uploadLocation).toBe("Message");
        expect(before?.locationId).toBe(id);

        // Edit to remove the file (text-only content)
        const result = yield* runMutator(messageServerMutators.edit, {
          args: { id, content: validParagraphContent },
          ctx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const after = yield* db.fileUpload.findUnique({ where: { id: file.id } });
        expect(after?.status).toBe("MarkedForDeletion");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should mark all files for deletion when editing to remove all attachments",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = createId();
        const file = yield* createFileUpload();
        const image = yield* createFileUpload({ mimeType: "image/png", fileName: "photo.png" });

        // Create message with both file and image
        yield* runMutator(messageServerMutators.create, {
          args: {
            id,
            content: createContentWithFileAndImage(file.id, image.id),
            toMemberId: FABIA_MEMBER_ID,
            createdAt: Date.now(),
            conversationId: createId(),
            reverseConversationId: createId(),
          },
          ctx,
        });

        // Edit to text-only
        const result = yield* runMutator(messageServerMutators.edit, {
          args: { id, content: validParagraphContent },
          ctx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const updatedFile = yield* db.fileUpload.findUnique({ where: { id: file.id } });
        const updatedImage = yield* db.fileUpload.findUnique({ where: { id: image.id } });
        expect(updatedFile?.status).toBe("MarkedForDeletion");
        expect(updatedImage?.status).toBe("MarkedForDeletion");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should replace file — mark old for deletion and associate new one",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = createId();
        const oldFile = yield* createFileUpload({ fileName: "old.pdf" });
        const newFile = yield* createFileUpload({ fileName: "new.pdf" });

        // Create message with old file
        yield* runMutator(messageServerMutators.create, {
          args: {
            id,
            content: createContentWithFile(oldFile.id),
            toMemberId: FABIA_MEMBER_ID,
            createdAt: Date.now(),
            conversationId: createId(),
            reverseConversationId: createId(),
          },
          ctx,
        });

        // Edit to replace with new file
        const result = yield* runMutator(messageServerMutators.edit, {
          args: { id, content: createContentWithFile(newFile.id) },
          ctx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const updatedOld = yield* db.fileUpload.findUnique({ where: { id: oldFile.id } });
        const updatedNew = yield* db.fileUpload.findUnique({ where: { id: newFile.id } });
        expect(updatedOld?.status).toBe("MarkedForDeletion");
        expect(updatedNew?.uploadLocation).toBe("Message");
        expect(updatedNew?.locationId).toBe(id);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should keep existing file and associate a new one when both are in edited content",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = createId();
        const existingFile = yield* createFileUpload({ fileName: "existing.pdf" });
        const newImage = yield* createFileUpload({ mimeType: "image/png", fileName: "new.png" });

        // Create message with existing file
        yield* runMutator(messageServerMutators.create, {
          args: {
            id,
            content: createContentWithFile(existingFile.id),
            toMemberId: FABIA_MEMBER_ID,
            createdAt: Date.now(),
            conversationId: createId(),
            reverseConversationId: createId(),
          },
          ctx,
        });

        // Edit to keep existing file and add new image
        const result = yield* runMutator(messageServerMutators.edit, {
          args: { id, content: createContentWithFileAndImage(existingFile.id, newImage.id) },
          ctx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const updatedExisting = yield* db.fileUpload.findUnique({ where: { id: existingFile.id } });
        const updatedNew = yield* db.fileUpload.findUnique({ where: { id: newImage.id } });
        // Existing file should remain associated (not marked for deletion)
        expect(updatedExisting?.uploadLocation).toBe("Message");
        expect(updatedExisting?.locationId).toBe(id);
        expect(updatedExisting?.status).toBe("Uploaded");
        // New image should be associated
        expect(updatedNew?.uploadLocation).toBe("Message");
        expect(updatedNew?.locationId).toBe(id);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should keep existing file when editing only the text content",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = createId();
        const file = yield* createFileUpload();

        // Create message with file
        yield* runMutator(messageServerMutators.create, {
          args: {
            id,
            content: createContentWithFile(file.id),
            toMemberId: FABIA_MEMBER_ID,
            createdAt: Date.now(),
            conversationId: createId(),
            reverseConversationId: createId(),
          },
          ctx,
        });

        // Edit to change text but keep the same file
        const updatedContentWithSameFile = {
          type: "doc" as const,
          content: [
            { type: "paragraph", content: [{ type: "text", text: "Updated text" }] },
            {
              type: "file",
              attrs: { id: file.id, title: "test.pdf", size: 1024, type: "application/pdf" },
            },
          ],
        };

        const result = yield* runMutator(messageServerMutators.edit, {
          args: { id, content: updatedContentWithSameFile },
          ctx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const updated = yield* db.fileUpload.findUnique({ where: { id: file.id } });
        expect(updated?.uploadLocation).toBe("Message");
        expect(updated?.locationId).toBe(id);
        expect(updated?.status).toBe("Uploaded");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should mark image for deletion when replacing image with file",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = createId();
        const image = yield* createFileUpload({ mimeType: "image/png", fileName: "photo.png" });
        const file = yield* createFileUpload({ fileName: "doc.pdf" });

        // Create message with image
        yield* runMutator(messageServerMutators.create, {
          args: {
            id,
            content: createContentWithImage(image.id),
            toMemberId: FABIA_MEMBER_ID,
            createdAt: Date.now(),
            conversationId: createId(),
            reverseConversationId: createId(),
          },
          ctx,
        });

        // Edit to replace image with file
        const result = yield* runMutator(messageServerMutators.edit, {
          args: { id, content: createContentWithFile(file.id) },
          ctx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const updatedImage = yield* db.fileUpload.findUnique({ where: { id: image.id } });
        const updatedFile = yield* db.fileUpload.findUnique({ where: { id: file.id } });
        expect(updatedImage?.status).toBe("MarkedForDeletion");
        expect(updatedFile?.uploadLocation).toBe("Message");
        expect(updatedFile?.locationId).toBe(id);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

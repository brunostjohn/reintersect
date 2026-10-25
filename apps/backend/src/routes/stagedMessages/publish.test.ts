import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { BadRequestError, NotFoundError } from "@reintersect/effect/errors";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Effect, Equal, Exit } from "effect";
import { vi } from "vitest";
import {
  BRUNO_CTX,
  createFileUpload,
  createServerTestLayer,
  FABIA_CTX,
  MockConfigProvider,
} from "#__test__/index";
import { STAGED_MESSAGE_NOT_FOUND } from "./failure";
import { publishStagedMessage } from "./publish";
import {
  finishedImage,
  imageContent,
  queueChatMessageBehind,
  STAGED_TEXT,
  sendStagedChatMessage,
  sendStagedDirectMessage,
} from "./stagedTestFixtures";

vi.mock("#circleChat/flag", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#circleChat/flag")>();
  const effect = await import("effect");

  return { ...actual, circleChatEnabled: () => effect.Effect.succeed(true) };
});

const notFound = Exit.fail(new NotFoundError({ message: STAGED_MESSAGE_NOT_FOUND }));

describe("publishStagedMessage", () => {
  it.effect(
    "publishes a staged circle message in a Zero transaction and places its upload",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const imageId = yield* finishedImage;
        const messageId = yield* sendStagedChatMessage();

        const published = yield* publishStagedMessage({
          ctx: BRUNO_CTX,
          messageId,
          payload: { kind: "circle", content: imageContent(imageId) },
        });

        expect(published).toStrictEqual({ published: true });
        expect(
          yield* db.teamMessageBoardPostComment.findUniqueOrThrow({ where: { id: messageId } }),
        ).toMatchObject({ uploadStaged: false, stagedUploads: null });
        expect(yield* db.circleStreamEntry.findUnique({ where: { messageId } })).toMatchObject({
          kind: "message",
        });
        expect(yield* db.fileUpload.findUniqueOrThrow({ where: { id: imageId } })).toMatchObject({
          uploadLocation: "Comment",
          locationId: messageId,
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "answers published again when a retry arrives after the publish committed",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const imageId = yield* finishedImage;
        const messageId = yield* sendStagedChatMessage();
        const payload = { kind: "circle" as const, content: imageContent(imageId) };

        yield* publishStagedMessage({ ctx: BRUNO_CTX, messageId, payload });

        const entry = yield* db.circleStreamEntry.findUniqueOrThrow({ where: { messageId } });
        const replayed = yield* publishStagedMessage({ ctx: BRUNO_CTX, messageId, payload });

        expect(replayed).toStrictEqual({ published: true });
        expect(yield* db.circleStreamEntry.findMany({ where: { messageId } })).toEqual([entry]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "publishes a queued message with only its text",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const headId = yield* sendStagedChatMessage();
        const messageId = yield* queueChatMessageBehind(headId);

        const published = yield* publishStagedMessage({
          ctx: BRUNO_CTX,
          messageId,
          payload: { kind: "circle", content: textDocument("And this") },
        });

        expect(published).toStrictEqual({ published: true });
        expect(
          yield* db.teamMessageBoardPostComment.findUniqueOrThrow({ where: { id: messageId } }),
        ).toMatchObject({ uploadStaged: false, stagedUploads: null });
        expect(
          yield* db.teamMessageBoardPostComment.findUniqueOrThrow({ where: { id: headId } }),
        ).toMatchObject({ uploadStaged: true });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "publishes a staged direct message with the conversation ids the caller minted",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const imageId = yield* finishedImage;
        const messageId = yield* sendStagedDirectMessage();

        const published = yield* publishStagedMessage({
          ctx: BRUNO_CTX,
          messageId,
          payload: {
            kind: "direct",
            content: imageContent(imageId),
            conversationId: createId(),
            reverseConversationId: createId(),
          },
        });

        expect(published).toStrictEqual({ published: true });
        expect(
          yield* db.memberChatMessage.findUniqueOrThrow({ where: { id: messageId } }),
        ).toMatchObject({ uploadStaged: false, stagedUploads: null });
        expect(yield* db.fileUpload.findUniqueOrThrow({ where: { id: imageId } })).toMatchObject({
          uploadLocation: "Message",
          locationId: messageId,
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "answers not found for someone else's staged message, an unknown id and the wrong kind",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const messageId = yield* sendStagedChatMessage();
        const content = textDocument(STAGED_TEXT);

        const byFabia = yield* publishStagedMessage({
          ctx: FABIA_CTX,
          messageId,
          payload: { kind: "circle", content },
        }).pipe(Effect.exit);
        const unknown = yield* publishStagedMessage({
          ctx: BRUNO_CTX,
          messageId: createId(),
          payload: { kind: "circle", content },
        }).pipe(Effect.exit);
        const asDirect = yield* publishStagedMessage({
          ctx: BRUNO_CTX,
          messageId,
          payload: {
            kind: "direct",
            content,
            conversationId: createId(),
            reverseConversationId: createId(),
          },
        }).pipe(Effect.exit);

        expect(Equal.equals(byFabia, notFound)).toBe(true);
        expect(Equal.equals(unknown, notFound)).toBe(true);
        expect(Equal.equals(asDirect, notFound)).toBe(true);
        expect(
          yield* db.teamMessageBoardPostComment.findUniqueOrThrow({ where: { id: messageId } }),
        ).toMatchObject({ uploadStaged: true });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "answers bad request and keeps the row staged when an attachment hasn't finished",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const pending = yield* createFileUpload({
          fileName: "a.png",
          mimeType: "image/png",
          status: "Pending",
        });
        const messageId = yield* sendStagedChatMessage();

        const published = yield* publishStagedMessage({
          ctx: BRUNO_CTX,
          messageId,
          payload: { kind: "circle", content: imageContent(pending.id) },
        }).pipe(Effect.exit);

        expect(
          Equal.equals(
            published,
            Exit.fail(
              new BadRequestError({
                message: "Every attachment must be one of your uploads that has finished",
              }),
            ),
          ),
        ).toBe(true);
        expect(
          yield* db.teamMessageBoardPostComment.findUniqueOrThrow({ where: { id: messageId } }),
        ).toMatchObject({ uploadStaged: true });
        expect(yield* db.circleStreamEntry.findUnique({ where: { messageId } })).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

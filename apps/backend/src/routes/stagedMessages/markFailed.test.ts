import type { StagedUploads } from "@reintersect/database/browser";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { NotFoundError } from "@reintersect/effect/errors";
import { Effect, Equal, Exit } from "effect";
import { vi } from "vitest";
import { BRUNO_CTX, createServerTestLayer, FABIA_CTX, MockConfigProvider } from "#__test__/index";
import { STAGED_MESSAGE_NOT_FOUND } from "./failure";
import { markStagedMessageFailed } from "./markFailed";
import { publishStagedMessage } from "./publish";
import {
  finishedImage,
  imageContent,
  STAGED_IMAGE_AND_DECK,
  sendStagedChatMessage,
  sendStagedDirectMessage,
} from "./stagedTestFixtures";

vi.mock("#circleChat/flag", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#circleChat/flag")>();
  const effect = await import("effect");

  return { ...actual, circleChatEnabled: () => effect.Effect.succeed(true) };
});

const notFound = Exit.fail(new NotFoundError({ message: STAGED_MESSAGE_NOT_FOUND }));

const failedFlags = (stagedUploads: StagedUploads | null) =>
  (stagedUploads ?? []).map(({ localId, failed }) => [localId, failed]);

const storedComment = Effect.fn("test.storedComment")(function* (messageId: string) {
  const db = yield* PrismaService;

  return yield* db.teamMessageBoardPostComment.findUniqueOrThrow({ where: { id: messageId } });
});

describe("markStagedMessageFailed", () => {
  it.effect(
    "marks the listed uploads of a staged circle message failed and the others not, then clears them",
    Effect.fn(
      function* () {
        const messageId = yield* sendStagedChatMessage(STAGED_IMAGE_AND_DECK);

        const marked = yield* markStagedMessageFailed({
          ctx: BRUNO_CTX,
          messageId,
          payload: { failedLocalIds: ["local-deck"] },
        });
        const afterMark = yield* storedComment(messageId);
        const cleared = yield* markStagedMessageFailed({
          ctx: BRUNO_CTX,
          messageId,
          payload: { failedLocalIds: [] },
        });
        const afterClear = yield* storedComment(messageId);

        expect(marked).toStrictEqual({ marked: true });
        expect(cleared).toStrictEqual({ marked: true });
        expect(failedFlags(afterMark.stagedUploads)).toEqual([
          ["local-image", false],
          ["local-deck", true],
        ]);
        expect(failedFlags(afterClear.stagedUploads)).toEqual([
          ["local-image", false],
          ["local-deck", false],
        ]);
        expect(afterClear).toMatchObject({ uploadStaged: true });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "leaves the row as it was when the same uploads are marked again",
    Effect.fn(
      function* () {
        const messageId = yield* sendStagedChatMessage(STAGED_IMAGE_AND_DECK);
        const options = {
          ctx: BRUNO_CTX,
          messageId,
          payload: { failedLocalIds: ["local-image"] },
        };

        yield* markStagedMessageFailed(options);

        const first = yield* storedComment(messageId);
        const again = yield* markStagedMessageFailed(options);

        expect(again).toStrictEqual({ marked: true });
        expect(yield* storedComment(messageId)).toEqual(first);
        expect(failedFlags(first.stagedUploads)).toEqual([
          ["local-image", true],
          ["local-deck", false],
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "marks a staged direct message without being told its kind",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const messageId = yield* sendStagedDirectMessage(STAGED_IMAGE_AND_DECK);

        const marked = yield* markStagedMessageFailed({
          ctx: BRUNO_CTX,
          messageId,
          payload: { failedLocalIds: ["local-image"] },
        });
        const stored = yield* db.memberChatMessage.findUniqueOrThrow({ where: { id: messageId } });

        expect(marked).toStrictEqual({ marked: true });
        expect(failedFlags(stored.stagedUploads)).toEqual([
          ["local-image", true],
          ["local-deck", false],
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "answers not found for someone else's staged message, a published message and an unknown id",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const imageId = yield* finishedImage;
        const stagedId = yield* sendStagedChatMessage();
        const publishedId = yield* sendStagedChatMessage();
        const payload = { failedLocalIds: ["local-image"] };

        yield* publishStagedMessage({
          ctx: BRUNO_CTX,
          messageId: publishedId,
          payload: { kind: "circle", content: imageContent(imageId) },
        });

        const byFabia = yield* markStagedMessageFailed({
          ctx: FABIA_CTX,
          messageId: stagedId,
          payload,
        }).pipe(Effect.exit);
        const published = yield* markStagedMessageFailed({
          ctx: BRUNO_CTX,
          messageId: publishedId,
          payload,
        }).pipe(Effect.exit);
        const unknown = yield* markStagedMessageFailed({
          ctx: BRUNO_CTX,
          messageId: createId(),
          payload,
        }).pipe(Effect.exit);

        expect(Equal.equals(byFabia, notFound)).toBe(true);
        expect(Equal.equals(published, notFound)).toBe(true);
        expect(Equal.equals(unknown, notFound)).toBe(true);
        expect(
          yield* db.teamMessageBoardPostComment.findMany({
            where: { id: { in: [stagedId, publishedId] } },
            select: { id: true, uploadStaged: true, stagedUploads: true },
            orderBy: { uploadStaged: "desc" },
          }),
        ).toEqual([
          {
            id: stagedId,
            uploadStaged: true,
            stagedUploads: [expect.not.objectContaining({ failed: true })],
          },
          { id: publishedId, uploadStaged: false, stagedUploads: null },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

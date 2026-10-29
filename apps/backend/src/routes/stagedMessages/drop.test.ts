import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { vi } from "vitest";
import { BRUNO_CTX, createServerTestLayer, FABIA_CTX, MockConfigProvider } from "#__test__/index";
import { evidenceKeys, purgedEvidence } from "#mutations/server/stories/testFixtures";
import { dropStagedMessage } from "./drop";
import { publishStagedMessage } from "./publish";
import {
  finishedImage,
  imageContent,
  sendStagedChatMessage,
  sendStagedDirectMessage,
} from "./stagedTestFixtures";

vi.mock("#circleChat/flag", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#circleChat/flag")>();
  const effect = await import("effect");

  return { ...actual, circleChatEnabled: () => effect.Effect.succeed(true) };
});

describe("dropStagedMessage", () => {
  it.effect(
    "drops the caller's staged circle message once and answers false after that",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const messageId = yield* sendStagedChatMessage();

        const dropped = yield* dropStagedMessage({ ctx: BRUNO_CTX, messageId });
        const again = yield* dropStagedMessage({ ctx: BRUNO_CTX, messageId });

        expect(dropped).toStrictEqual({ dropped: true });
        expect(again).toStrictEqual({ dropped: false });
        expect(
          yield* db.teamMessageBoardPostComment.findUnique({ where: { id: messageId } }),
        ).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "drops the caller's staged direct message without being told its kind",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const messageId = yield* sendStagedDirectMessage();

        const dropped = yield* dropStagedMessage({ ctx: BRUNO_CTX, messageId });

        expect(dropped).toStrictEqual({ dropped: true });
        expect(yield* db.memberChatMessage.findUnique({ where: { id: messageId } })).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "asks Stories to purge the evidence of each dropped message, and nothing for a refused drop",
    Effect.fn(
      function* () {
        const chatId = yield* sendStagedChatMessage();
        const directId = yield* sendStagedDirectMessage();

        yield* dropStagedMessage({ ctx: FABIA_CTX, messageId: chatId });

        expect(yield* purgedEvidence).toStrictEqual([]);

        yield* dropStagedMessage({ ctx: BRUNO_CTX, messageId: chatId });
        yield* dropStagedMessage({ ctx: BRUNO_CTX, messageId: directId });

        expect(yield* purgedEvidence).toStrictEqual(
          evidenceKeys([
            ["chatMessage", chatId],
            ["dmMessage", directId],
          ]),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "leaves someone else's staged message, a published message and an unknown id alone",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const imageId = yield* finishedImage;
        const stagedId = yield* sendStagedChatMessage();
        const publishedId = yield* sendStagedChatMessage();

        yield* publishStagedMessage({
          ctx: BRUNO_CTX,
          messageId: publishedId,
          payload: { kind: "circle", content: imageContent(imageId) },
        });

        const byFabia = yield* dropStagedMessage({ ctx: FABIA_CTX, messageId: stagedId });
        const published = yield* dropStagedMessage({ ctx: BRUNO_CTX, messageId: publishedId });
        const unknown = yield* dropStagedMessage({ ctx: BRUNO_CTX, messageId: createId() });

        expect([byFabia, published, unknown]).toStrictEqual([
          { dropped: false },
          { dropped: false },
          { dropped: false },
        ]);
        expect(
          yield* db.teamMessageBoardPostComment.findMany({
            where: { id: { in: [stagedId, publishedId] } },
            select: { id: true, uploadStaged: true },
            orderBy: { uploadStaged: "desc" },
          }),
        ).toEqual([
          { id: stagedId, uploadStaged: true },
          { id: publishedId, uploadStaged: false },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

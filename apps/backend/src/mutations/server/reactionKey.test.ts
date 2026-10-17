import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { customReactionKey } from "@reintersect/effect/schema";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { createAllDbsLayer, runTransaction } from "@reintersect/zero/test";
import { Effect, Equal, Exit } from "effect";
import { requireWorkspaceReactionKey } from "#mutations/server/reactionKey";

const ctx = { orgId: REINTERSECT_ORG_ID };

const createCustomEmoji = Effect.fn("test.createCustomEmoji")(function* (deletedAt?: Date) {
  const db = yield* PrismaService;

  const name = `emoji_${createId().slice(0, 12)}`;

  return yield* db.customEmoji.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      name,
      activeName: deletedAt === undefined ? name : null,
      image: `customEmoji/${createId()}/source.png`,
      deletedAt,
    },
  });
});

const expectInvalidEmoji = (result: Exit.Exit<unknown, unknown>, message: string) =>
  expect(
    Equal.equals(
      result,
      Exit.fail(new InvalidArgumentException({ message, argumentName: "emoji" })),
    ),
  ).toBe(true);

describe("requireWorkspaceReactionKey", () => {
  it.effect(
    "accepts a unicode emoji as a standard reaction",
    Effect.fn(
      function* () {
        const result = yield* runTransaction(requireWorkspaceReactionKey({ emoji: "👍", ctx }));

        expect(result).toEqual({ key: { _tag: "unicode", emoji: "👍" }, kind: "standard" });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "accepts a custom emoji from the caller's workspace",
    Effect.fn(
      function* () {
        const emoji = yield* createCustomEmoji();
        const result = yield* runTransaction(
          requireWorkspaceReactionKey({ emoji: customReactionKey(emoji.id), ctx }),
        );

        expect(result).toEqual({
          key: { _tag: "custom", customEmojiId: emoji.id },
          kind: "custom",
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "accepts a removed custom emoji so existing chips can still be joined",
    Effect.fn(
      function* () {
        const emoji = yield* createCustomEmoji(new Date());
        const result = yield* runTransaction(
          requireWorkspaceReactionKey({ emoji: customReactionKey(emoji.id), ctx }),
        );

        expect(result.kind).toBe("custom");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "rejects a custom key without an id",
    Effect.fn(
      function* () {
        const result = yield* runTransaction(
          requireWorkspaceReactionKey({ emoji: "custom:", ctx }),
        ).pipe(Effect.exit);

        expectInvalidEmoji(result, "Invalid reaction emoji");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "rejects a custom emoji that does not exist in the workspace",
    Effect.fn(
      function* () {
        const result = yield* runTransaction(
          requireWorkspaceReactionKey({ emoji: customReactionKey(createId()), ctx }),
        ).pipe(Effect.exit);

        expectInvalidEmoji(result, "Unknown custom emoji");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

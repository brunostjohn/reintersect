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
  createAllDbsLayer,
  expectParseError,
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

describe("[zero.server] message.delete", () => {
  it.effect(
    "should fail with invalid CUID for id",
    Effect.fn(
      function* () {
        const result = yield* runMutator(messageServerMutators.delete, {
          args: { id: "not-a-valid-cuid" },
          ctx,
        }).pipe(Effect.exit);

        expectParseError(result, "Invalid cuid2 ID");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should successfully delete a message",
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

        const result = yield* runMutator(messageServerMutators.delete, {
          args: { id },
          ctx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const deleted = yield* db.memberChatMessage
          .findFirst({ where: { id } })
          .pipe(Effect.map(Option.fromNullable));

        expect(Option.isNone(deleted)).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

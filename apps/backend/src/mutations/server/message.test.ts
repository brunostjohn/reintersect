// @ts-expect-error: vitest exists at runtime
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { InvalidTiptapContentError } from "@reintersect/effect/errors";
import { Effect, Equal, Exit, ParseResult } from "effect";
import {
  createAllDbsLayer,
  emptyContent,
  filePlaceholderContent,
  MockConfigProvider,
  runMutator,
} from "@/__test__";
import { messageServerMutators } from "@/mutations/server/message";

describe("[zero.server] message.create", () => {
  it.effect(
    "should fail with invalid CUID for id",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(messageServerMutators.create, {
          args: {
            id: "not-a-valid-cuid",
            content: { type: "doc", content: [] },
            toMemberId: FABIA_MEMBER_ID,
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(expect.any(ParseResult.ParseError)));
        if (Exit.isFailure(mutatorResult)) {
          expect(mutatorResult.cause.toString()).toContain("Invalid cuid2 ID");
        }
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should fail with InvalidTiptapContentError for empty content",
    Effect.fn(
      function* () {
        const result = yield* runMutator(messageServerMutators.create, {
          args: {
            id: createId(),
            content: emptyContent,
            toMemberId: FABIA_MEMBER_ID,
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(
          Equal.equals(
            result,
            Exit.fail(new InvalidTiptapContentError({ message: "Content is empty" })),
          ),
        ).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should fail with InvalidTiptapContentError for content with placeholder nodes",
    Effect.fn(
      function* () {
        const result = yield* runMutator(messageServerMutators.create, {
          args: {
            id: createId(),
            content: filePlaceholderContent,
            toMemberId: FABIA_MEMBER_ID,
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(
          Equal.equals(
            result,
            Exit.fail(new InvalidTiptapContentError({ message: "Content has placeholder nodes" })),
          ),
        ).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

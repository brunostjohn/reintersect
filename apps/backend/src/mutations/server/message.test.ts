import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { IdError } from "@reintersect/effect/utils";
import { Effect, Exit } from "effect";
import { createAllDbsLayer, MockConfigProvider, runMutator } from "@/__test__";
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

        expect(mutatorResult).toStrictEqual(Exit.fail(new IdError({ message: "Invalid ID" })));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

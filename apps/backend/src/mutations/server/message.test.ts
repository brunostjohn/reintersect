import { Effect, Exit } from "effect";
import { it, describe, expect } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  REINTERSECT_ORG_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
} from "@reintersect/database";

import { createAllDbsLayer, MockConfigProvider, runMutator } from "@/__test__";

import { messageServerMutators } from "./message";
import { IdError } from "@/effectUtils";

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

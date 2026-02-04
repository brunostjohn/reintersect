import { Effect, Exit } from "effect";
import { it, describe, expect } from "@effect/vitest";
import { BRUNO_MEMBER_ID, REINTERSECT_ORG_ID, BRUNO_USER_ID } from "@reintersect/database";

import { createAllDbsLayer, MockConfigProvider, runMutator } from "@/__test__";

import { searchesServerMutators } from "./searches";
import { IdError } from "@/effectUtils";

describe("[zero.server] searches.create", () => {
  it.effect(
    "should fail with invalid CUID for id",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(searchesServerMutators.create, {
          args: {
            id: "not-a-valid-cuid",
            query: "test query",
            type: "post",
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

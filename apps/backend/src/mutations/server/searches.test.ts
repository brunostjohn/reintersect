import { describe, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, BRUNO_USER_ID, REINTERSECT_ORG_ID } from "@reintersect/database";
import { Effect } from "effect";
import {
  createAllDbsLayer,
  expectParseError,
  MockConfigProvider,
  runMutator,
} from "#__test__/index";
import { searchesServerMutators } from "#mutations/server/searches";

describe("[zero.server] searches.create", () => {
  it.effect(
    "should fail with invalid CUID for id",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(searchesServerMutators.create, {
          args: {
            createdAt: Date.now(),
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

        expectParseError(mutatorResult, "Invalid cuid2 ID");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

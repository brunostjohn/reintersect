// @ts-expect-error: vitest exists at runtime
import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, BRUNO_USER_ID, REINTERSECT_ORG_ID } from "@reintersect/database";
import { Effect, Exit, ParseResult } from "effect";
import { createAllDbsLayer, MockConfigProvider, runMutator } from "@/__test__";
import { searchesServerMutators } from "@/mutations/server/searches";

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

        expect(mutatorResult).toStrictEqual(Exit.fail(expect.any(ParseResult.ParseError)));
        if (Exit.isFailure(mutatorResult)) {
          expect(mutatorResult.cause.toString()).toContain("Invalid cuid2 ID");
        }
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

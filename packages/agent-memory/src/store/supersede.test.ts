import { describe, expect, it } from "@effect/vitest";
import {
  REINTERSECT_ORG_ID,
  SUPERSEDED_MEMORY_ID,
  SUPERSEDING_MEMORY_ID,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect } from "effect";
import { walkSupersedeChain } from "./supersede";

const FOREIGN_ORG_ID = "org0anotherworkspace0001";

const START_HOP = 0;

describe("walkSupersedeChain", () => {
  it.effect(
    "follows the chain inside the caller's organization and finds nothing outside it",
    () =>
      Effect.gen(function* () {
        const tip = yield* walkSupersedeChain({
          hops: START_HOP,
          memoryId: SUPERSEDED_MEMORY_ID,
          organizationId: REINTERSECT_ORG_ID,
        });

        expect(tip.id).toBe(SUPERSEDING_MEMORY_ID);

        const failure = yield* Effect.flip(
          walkSupersedeChain({
            hops: START_HOP,
            memoryId: SUPERSEDED_MEMORY_ID,
            organizationId: FOREIGN_ORG_ID,
          }),
        );

        expect(failure._tag).toBe("PrismaRecordNotFoundError");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});

import { describe, expect, it } from "@effect/vitest";
import {
  REINTERSECT_ORG_ID,
  SUPERSEDED_MEMORY_ID,
  SUPERSEDING_MEMORY_ID,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, HashMap, Option } from "effect";
import { SUPERSEDE_CHAIN_MAX_HOPS, walkSupersedeChains } from "./supersede";

const FOREIGN_ORG_ID = "org0anotherworkspace0001";

const START_HOP = 0;

describe("walkSupersedeChains", () => {
  it.effect(
    "follows the chain inside the caller's organization and finds nothing outside it",
    () =>
      Effect.gen(function* () {
        const tip = yield* walkSupersedeChains({
          hops: START_HOP,
          memoryIds: [SUPERSEDED_MEMORY_ID, SUPERSEDING_MEMORY_ID],
          organizationId: REINTERSECT_ORG_ID,
        });

        expect(Option.getOrThrow(HashMap.get(tip, SUPERSEDED_MEMORY_ID)).id).toBe(
          SUPERSEDING_MEMORY_ID,
        );
        expect(Option.getOrThrow(HashMap.get(tip, SUPERSEDING_MEMORY_ID)).id).toBe(
          SUPERSEDING_MEMORY_ID,
        );

        const bounded = yield* walkSupersedeChains({
          hops: SUPERSEDE_CHAIN_MAX_HOPS,
          memoryIds: [SUPERSEDED_MEMORY_ID, SUPERSEDING_MEMORY_ID],
          organizationId: REINTERSECT_ORG_ID,
        });

        expect(Option.getOrThrow(HashMap.get(bounded, SUPERSEDED_MEMORY_ID)).id).toBe(
          SUPERSEDED_MEMORY_ID,
        );

        const failure = yield* Effect.flip(
          walkSupersedeChains({
            hops: START_HOP,
            memoryIds: [SUPERSEDED_MEMORY_ID, SUPERSEDING_MEMORY_ID],
            organizationId: FOREIGN_ORG_ID,
          }),
        );

        expect(failure._tag).toBe("MemoryNotFoundError");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});

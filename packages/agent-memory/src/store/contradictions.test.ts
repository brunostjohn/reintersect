import type { MemoryContradictionWrite } from "./contradictions";
import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_MEMORY_ID,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
  REINTERSECT_WORKSPACE_MEMORY_ID,
  SUPERSEDED_MEMORY_ID,
  SUPERSEDING_MEMORY_ID,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Option } from "effect";
import { recordContradictions, takeContradiction } from "./contradictions";

const contradiction = (
  overrides: Partial<MemoryContradictionWrite> = {},
): MemoryContradictionWrite => ({
  conversationId: null,
  memberId: BRUNO_MEMBER_ID,
  newMemoryId: SUPERSEDING_MEMORY_ID,
  organizationId: REINTERSECT_ORG_ID,
  previousMemoryId: SUPERSEDED_MEMORY_ID,
  ...overrides,
});

const previousIdOf = (taken: Option.Option<{ readonly previous: { readonly id: string } }>) =>
  Option.map(taken, ({ previous }) => previous.id);

describe("contradictions", () => {
  it.effect(
    "records nothing for an empty batch and surfaces a recorded contradiction exactly once",
    () =>
      Effect.gen(function* () {
        expect(yield* recordContradictions([])).toBe(0);
        expect(Option.isNone(yield* takeContradiction({ memberId: BRUNO_MEMBER_ID }))).toBe(true);
        expect(yield* recordContradictions([contradiction()])).toBe(1);

        const first = yield* takeContradiction({ memberId: BRUNO_MEMBER_ID });

        expect(previousIdOf(first)).toStrictEqual(Option.some(SUPERSEDED_MEMORY_ID));
        expect(Option.map(first, ({ latest }) => latest.id)).toStrictEqual(
          Option.some(SUPERSEDING_MEMORY_ID),
        );
        expect(Option.isNone(yield* takeContradiction({ memberId: BRUNO_MEMBER_ID }))).toBe(true);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "takes the newest pending row first and leaves another member's alone",
    () =>
      Effect.gen(function* () {
        yield* recordContradictions([
          contradiction(),
          contradiction({ memberId: FABIA_MEMBER_ID }),
        ]);
        yield* recordContradictions([
          contradiction({
            newMemoryId: REINTERSECT_WORKSPACE_MEMORY_ID,
            previousMemoryId: BRUNO_MEMORY_ID,
          }),
        ]);

        expect(previousIdOf(yield* takeContradiction({ memberId: BRUNO_MEMBER_ID }))).toStrictEqual(
          Option.some(BRUNO_MEMORY_ID),
        );
        expect(previousIdOf(yield* takeContradiction({ memberId: BRUNO_MEMBER_ID }))).toStrictEqual(
          Option.some(SUPERSEDED_MEMORY_ID),
        );
        expect(Option.isNone(yield* takeContradiction({ memberId: BRUNO_MEMBER_ID }))).toBe(true);
        expect(previousIdOf(yield* takeContradiction({ memberId: FABIA_MEMBER_ID }))).toStrictEqual(
          Option.some(SUPERSEDED_MEMORY_ID),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});

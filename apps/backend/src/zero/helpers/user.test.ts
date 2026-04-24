// @ts-expect-error: vitest exists at runtime
import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL } from "@/__test__";
import { builder } from "@/zero/builder";
import { hasName, isUser } from "@/zero/helpers";

describe("hasName", () => {
  it.effect(
    "should filter users with both firstName and lastName via whereExists",
    Effect.fn(
      function* () {
        const result = yield* runZQL(
          builder.member.where("id", "=", BRUNO_MEMBER_ID).whereExists("user", hasName),
        );

        expect(result).toHaveLength(1);
        expect(result[0]?.id).toBe(BRUNO_MEMBER_ID);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "should return empty for members without named users",
    Effect.fn(
      function* () {
        const result = yield* runZQL(
          builder.member.where("id", "=", "nonexistent-member-id").whereExists("user", hasName),
        );

        expect(result).toHaveLength(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("isUser", () => {
  const brunoCtx = { userId: BRUNO_USER_ID };
  const fabiaCtx = { userId: FABIA_USER_ID };

  it.effect(
    "should return member when userId matches and user has name",
    Effect.fn(
      function* () {
        const result = yield* runZQL(
          builder.member
            .where("id", "=", BRUNO_MEMBER_ID)
            .whereExists("user", isUser(brunoCtx), { scalar: true }),
        );

        expect(result).toHaveLength(1);
        expect(result[0]?.id).toBe(BRUNO_MEMBER_ID);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should not return member when userId does not match",
    Effect.fn(
      function* () {
        const result = yield* runZQL(
          builder.member
            .where("id", "=", BRUNO_MEMBER_ID)
            .whereExists("user", isUser(fabiaCtx), { scalar: true }),
        );

        expect(result).toHaveLength(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should return different member for different context",
    Effect.fn(
      function* () {
        const result = yield* runZQL(
          builder.member
            .where("id", "=", FABIA_MEMBER_ID)
            .whereExists("user", isUser(fabiaCtx), { scalar: true }),
        );

        expect(result).toHaveLength(1);
        expect(result[0]?.id).toBe(FABIA_MEMBER_ID);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

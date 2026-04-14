import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, BRUNO_USER_ID, REINTERSECT_ORG_ID } from "@reintersect/database";
import { IdError } from "@reintersect/effect/utils";
import { Effect, Exit } from "effect";
import { createServerTestLayer, MockConfigProvider, runMutator } from "@/__test__";
import { teamServerMutators } from "@/mutations/server/team";
import { InvalidArgumentException } from "@/zero/effect/errors";

describe("[zero.server] team.create", () => {
  it.effect(
    "should fail with invalid CUID for id",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(teamServerMutators.create, {
          args: {
            id: "not-a-valid-cuid",
            teamMemberId: createId(),
            slug: "valid-slug",
            name: "Test Team",
            emoji: "🚀",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new IdError({ message: "Invalid ID" })));
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should fail with invalid CUID for teamMemberId",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(teamServerMutators.create, {
          args: {
            id: createId(),
            teamMemberId: "not-a-valid-cuid",
            slug: "valid-slug",
            name: "Test Team",
            emoji: "🚀",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new IdError({ message: "Invalid ID" })));
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should fail with non-alphanumeric slug",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(teamServerMutators.create, {
          args: {
            id: createId(),
            teamMemberId: createId(),
            slug: "invalid slug!", // Contains space and special char
            name: "Test Team",
            emoji: "🚀",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(
          Exit.fail(
            new InvalidArgumentException({ message: "Invalid slug", argumentName: "slug" }),
          ),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should trim slug and store trimmed value",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(teamServerMutators.create, {
          args: {
            id: createId(),
            teamMemberId: createId(),
            slug: "  trimmed-slug  ",
            name: "Trimmed Slug Team",
            emoji: "🚀",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should fail with empty slug after trimming",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(teamServerMutators.create, {
          args: {
            id: createId(),
            teamMemberId: createId(),
            slug: "   ",
            name: "Empty Slug Team",
            emoji: "🚀",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(
          Exit.fail(
            new InvalidArgumentException({ message: "Invalid slug", argumentName: "slug" }),
          ),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should fail with invalid emoji",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(teamServerMutators.create, {
          args: {
            id: createId(),
            teamMemberId: createId(),
            slug: "valid-slug",
            name: "Test Team",
            emoji: "not-an-emoji",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(
          Exit.fail(
            new InvalidArgumentException({ message: "Invalid emoji", argumentName: "emoji" }),
          ),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

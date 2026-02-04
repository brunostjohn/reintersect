import { Effect, Exit } from "effect";
import { it, describe, expect } from "@effect/vitest";
import { BRUNO_MEMBER_ID, REINTERSECT_ORG_ID, BRUNO_USER_ID } from "@reintersect/database";
import { createId } from "@paralleldrive/cuid2";

import { createServerTestLayer, MockConfigProvider, runMutator } from "@/__test__";

import { teamServerMutators } from "./team";
import { IdError } from "@/effectUtils";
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

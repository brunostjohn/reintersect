import { Effect, Exit } from "effect";
import { it, describe, expect } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  REINTERSECT_ORG_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
} from "@reintersect/database";

import { createServerTestLayer, MockConfigProvider, runMutator } from "@/__test__";

import { teamMemberServerMutators } from "./teamMember";
import { IdError } from "@/effectUtils";

describe("[zero.server] teamMember.add", () => {
  it.effect(
    "should fail with invalid CUID for id",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(teamMemberServerMutators.add, {
          args: {
            id: "not-a-valid-cuid",
            teamSlug: "bruno-only",
            memberId: FABIA_MEMBER_ID,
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
});

describe("[zero.server] teamMember.remove", () => {
  it.effect(
    "should fail with invalid CUID for memberId",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(teamMemberServerMutators.remove, {
          args: {
            teamSlug: "bruno-only",
            memberId: "not-a-valid-cuid",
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
});

describe("[zero.server] teamMember.updateRole", () => {
  it.effect(
    "should fail with invalid CUID for memberId",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(teamMemberServerMutators.updateRole, {
          args: {
            teamSlug: "bruno-only",
            memberId: "not-a-valid-cuid",
            role: "Admin",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new IdError({ message: "Invalid ID" })));
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );
});

// @ts-expect-error: vitest exists at runtime
import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect, Exit, ParseResult } from "effect";
import { createServerTestLayer, MockConfigProvider, runMutator } from "@/__test__";
import { teamMemberServerMutators } from "@/mutations/server/teamMember";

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

        expect(mutatorResult).toStrictEqual(Exit.fail(expect.any(ParseResult.ParseError)));
        if (Exit.isFailure(mutatorResult)) {
          expect(mutatorResult.cause.toString()).toContain("Invalid cuid2 ID");
        }
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] teamMember.batchAdd", () => {
  it.effect(
    "should batch add members via server mutator",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(teamMemberServerMutators.batchAdd, {
          args: {
            slug: "bruno-only",
            members: [{ memberId: FABIA_MEMBER_ID, role: "member" }],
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
});

// describe("[zero.server] teamMember.remove", () => {
//   it.effect(
//     "should fail with invalid CUID for memberId",
//     Effect.fn(
//       function* () {
//         const mutatorResult = yield* runMutator(teamMemberServerMutators.remove, {
//           args: {
//             teamSlug: "bruno-only",
//             memberId: "not-a-valid-cuid",
//           },
//           ctx: {
//             memberId: BRUNO_MEMBER_ID,
//             orgId: REINTERSECT_ORG_ID,
//             userId: BRUNO_USER_ID,
//           },
//         }).pipe(Effect.exit);

//         expect(mutatorResult).toStrictEqual(Exit.fail(new IdError({ message: "Invalid ID" })));
//       },
//       Effect.provide(createServerTestLayer({ seed: true })),
//       Effect.withConfigProvider(MockConfigProvider),
//     ),
//   );
// });

// describe("[zero.server] teamMember.updateRole", () => {
//   it.effect(
//     "should fail with invalid CUID for memberId",
//     Effect.fn(
//       function* () {
//         const mutatorResult = yield* runMutator(teamMemberServerMutators.updateRole, {
//           args: {
//             teamSlug: "bruno-only",
//             memberId: "not-a-valid-cuid",
//             role: "admin",
//           },
//           ctx: {
//             memberId: BRUNO_MEMBER_ID,
//             orgId: REINTERSECT_ORG_ID,
//             userId: BRUNO_USER_ID,
//           },
//         }).pipe(Effect.exit);

//         expect(mutatorResult).toStrictEqual(Exit.fail(new IdError({ message: "Invalid ID" })));
//       },
//       Effect.withConfigProvider(MockConfigProvider),
//       Effect.provide(createServerTestLayer({ seed: true })),
//     ),
//   );
// });

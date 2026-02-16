import { Effect, Exit, Option } from "effect";
import { it, describe, expect } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  BRUNO_USER_ID,
} from "@reintersect/database";

import { createAllDbsLayer, runMutator } from "@/__test__";

import { memberClientMutators } from "./member";

describe("[zero.client] member.updateProfile", () => {
  it.effect(
    "should update first name and last name",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const mutatorResult = yield* runMutator(memberClientMutators.updateProfile, {
          args: { firstName: "NewFirst", lastName: "NewLast" },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const updatedUser = yield* db.user
          .findFirst({
            where: { id: BRUNO_USER_ID },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(updatedUser.firstName).toBe("NewFirst");
        expect(updatedUser.lastName).toBe("NewLast");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should update subtitle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const mutatorResult = yield* runMutator(memberClientMutators.updateProfile, {
          args: { subtitle: "New Subtitle" },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const updatedMember = yield* db.member
          .findFirst({
            where: { id: BRUNO_MEMBER_ID },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(updatedMember.subtitle).toBe("New Subtitle");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should update all profile fields at once",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const mutatorResult = yield* runMutator(memberClientMutators.updateProfile, {
          args: { firstName: "AllFirst", lastName: "AllLast", subtitle: "All Subtitle" },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const updatedUser = yield* db.user
          .findFirst({
            where: { id: BRUNO_USER_ID },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        const updatedMember = yield* db.member
          .findFirst({
            where: { id: BRUNO_MEMBER_ID },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(updatedUser.firstName).toBe("AllFirst");
        expect(updatedUser.lastName).toBe("AllLast");
        expect(updatedMember.subtitle).toBe("All Subtitle");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should succeed with no fields provided (no-op)",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        // Get the original values
        const originalUser = yield* db.user
          .findFirst({
            where: { id: BRUNO_USER_ID },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        const originalMember = yield* db.member
          .findFirst({
            where: { id: BRUNO_MEMBER_ID },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        // Call with empty args
        const mutatorResult = yield* runMutator(memberClientMutators.updateProfile, {
          args: {},
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        // Verify nothing changed
        const unchangedUser = yield* db.user
          .findFirst({
            where: { id: BRUNO_USER_ID },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        const unchangedMember = yield* db.member
          .findFirst({
            where: { id: BRUNO_MEMBER_ID },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(unchangedUser.firstName).toBe(originalUser.firstName);
        expect(unchangedUser.lastName).toBe(originalUser.lastName);
        expect(unchangedMember.subtitle).toBe(originalMember.subtitle);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

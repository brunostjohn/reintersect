import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect, Equal, Exit, Option } from "effect";
import { createAllDbsLayer, runMutator } from "#__test__/index";
import { InvalidArgumentException } from "#effect/errors";
import { memberClientMutators } from "#mutations/index";

describe("[zero.client] member.updateProfile", () => {
  it.effect(
    "should update first name and last name and sync the name field",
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
        expect(updatedUser.name).toBe("NewFirst NewLast");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should update only first name and sync the name field with existing last name",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        // Get original last name
        const originalUser = yield* db.user
          .findFirst({
            where: { id: BRUNO_USER_ID },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        const mutatorResult = yield* runMutator(memberClientMutators.updateProfile, {
          args: { firstName: "OnlyFirst" },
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

        expect(updatedUser.firstName).toBe("OnlyFirst");
        expect(updatedUser.lastName).toBe(originalUser.lastName);
        expect(updatedUser.name).toBe(`OnlyFirst ${originalUser.lastName}`);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should update only last name and sync the name field with existing first name",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        // Get original first name
        const originalUser = yield* db.user
          .findFirst({
            where: { id: BRUNO_USER_ID },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        const mutatorResult = yield* runMutator(memberClientMutators.updateProfile, {
          args: { lastName: "OnlyLast" },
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

        expect(updatedUser.firstName).toBe(originalUser.firstName);
        expect(updatedUser.lastName).toBe("OnlyLast");
        expect(updatedUser.name).toBe(`${originalUser.firstName} OnlyLast`);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should trim first name, last name, and subtitle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const mutatorResult = yield* runMutator(memberClientMutators.updateProfile, {
          args: {
            firstName: "  TrimmedFirst  ",
            lastName: "  TrimmedLast  ",
            subtitle: "  Trimmed Subtitle  ",
          },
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

        expect(updatedUser.firstName).toBe("TrimmedFirst");
        expect(updatedUser.lastName).toBe("TrimmedLast");
        expect(updatedUser.name).toBe("TrimmedFirst TrimmedLast");
        expect(updatedMember.subtitle).toBe("Trimmed Subtitle");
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

  it.effect(
    "should reject clearing a name that could leave a stale search document",
    Effect.fn(
      function* () {
        const result = yield* runMutator(memberClientMutators.updateProfile, {
          args: { firstName: "   " },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(
          Equal.equals(
            result,
            Exit.fail(
              new InvalidArgumentException({
                argumentName: "firstName",
                message: "First name cannot be empty",
              }),
            ),
          ),
        ).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

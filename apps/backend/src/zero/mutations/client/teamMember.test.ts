import { Effect, Exit, Option } from "effect";
import { it, describe, expect } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
} from "@reintersect/database";
import { createId } from "@paralleldrive/cuid2";
import { NoSuchElementException } from "effect/Cause";

import { createAllDbsLayer, runMutator } from "@/__test__";

import { teamMemberClientMutators } from "./teamMember";
import {
  AlreadyExistsException,
  InvalidArgumentException,
  NoActionsOnYourselfException,
  NotAllowedException,
} from "../effect/errors";

describe("[zero.client] teamMember.add", () => {
  it.effect(
    "should add a member to a team when user is admin",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const teamMemberId = createId();

        // Bruno is owner of bruno-and-fabia team, add Austin
        const mutatorResult = yield* runMutator(teamMemberClientMutators.add, {
          args: {
            id: teamMemberId,
            teamSlug: "bruno-only",
            memberId: FABIA_MEMBER_ID,
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const addedMember = yield* db.teamMember
          .findFirst({
            where: { id: teamMemberId },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(addedMember.memberId).toBe(FABIA_MEMBER_ID);
        expect(addedMember.role).toBe("Member");
        expect(addedMember.disabled).toBe(false);
      },
      Effect.provide(createAllDbsLayer({ seed: true }))
    )
  );

  it.effect(
    "should fail if member already exists in team",
    Effect.fn(
      function* () {
        // Bruno and Fabia are both in bruno-and-fabia team
        const mutatorResult = yield* runMutator(teamMemberClientMutators.add, {
          args: {
            id: createId(),
            teamSlug: "bruno-and-fabia",
            memberId: FABIA_MEMBER_ID,
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(
          Exit.fail(
            new AlreadyExistsException({
              message: "Member already in team",
              entityName: "teamMember",
            })
          )
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true }))
    )
  );

  it.effect(
    "should fail if user is not admin or owner",
    Effect.fn(
      function* () {
        // Fabia is admin in bruno-and-fabia, but let's try with a non-admin
        // This would fail because Fabia is not in bruno-only team
        const mutatorResult = yield* runMutator(teamMemberClientMutators.add, {
          args: {
            id: createId(),
            teamSlug: "bruno-only",
            memberId: AUSTIN_MEMBER_ID,
          },
          ctx: {
            memberId: FABIA_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: FABIA_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true }))
    )
  );

  it.effect(
    "should re-enable a previously disabled team member",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        // First, disable Austin in bruno-and-fabia team
        yield* db.teamMember.updateMany({
          where: {
            memberId: AUSTIN_MEMBER_ID,
            team: { slug: "bruno-and-fabia" },
          },
          data: { disabled: true },
        });

        // Verify Austin is disabled
        const disabledMember = yield* db.teamMember
          .findFirst({
            where: {
              memberId: AUSTIN_MEMBER_ID,
              team: { slug: "bruno-and-fabia" },
            },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(disabledMember.disabled).toBe(true);

        // Now try to add Austin again - should re-enable
        const mutatorResult = yield* runMutator(teamMemberClientMutators.add, {
          args: {
            id: createId(), // This ID won't be used since we're updating
            teamSlug: "bruno-and-fabia",
            memberId: AUSTIN_MEMBER_ID,
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        // Verify Austin is now enabled
        const reenabledMember = yield* db.teamMember
          .findFirst({
            where: {
              memberId: AUSTIN_MEMBER_ID,
              team: { slug: "bruno-and-fabia" },
            },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(reenabledMember.disabled).toBe(false);
        // Should keep the same team member record
        expect(reenabledMember.id).toBe(disabledMember.id);
      },
      Effect.provide(createAllDbsLayer({ seed: true }))
    )
  );
});

describe("[zero.client] teamMember.remove", () => {
  it.effect(
    "should disable a team member",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        // Bruno is owner of bruno-and-fabia, remove Austin
        const mutatorResult = yield* runMutator(teamMemberClientMutators.remove, {
          args: {
            teamSlug: "bruno-and-fabia",
            memberId: AUSTIN_MEMBER_ID,
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const removedMember = yield* db.teamMember
          .findFirst({
            where: {
              memberId: AUSTIN_MEMBER_ID,
              team: { slug: "bruno-and-fabia" },
            },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(removedMember.disabled).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true }))
    )
  );

  it.effect(
    "should fail if user is not admin or owner",
    Effect.fn(
      function* () {
        // Fabia is not in frens team, cannot remove Austin
        const mutatorResult = yield* runMutator(teamMemberClientMutators.remove, {
          args: {
            teamSlug: "frens",
            memberId: AUSTIN_MEMBER_ID,
          },
          ctx: {
            memberId: FABIA_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: FABIA_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true }))
    )
  );

  it.effect(
    "should fail when admin tries to remove themselves",
    Effect.fn(
      function* () {
        // Austin is Admin in frens team, tries to remove himself
        const mutatorResult = yield* runMutator(teamMemberClientMutators.remove, {
          args: {
            teamSlug: "frens",
            memberId: AUSTIN_MEMBER_ID,
          },
          ctx: {
            memberId: AUSTIN_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: AUSTIN_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(
          Exit.fail(
            new NoActionsOnYourselfException({ message: "Cannot remove yourself from team" })
          )
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true }))
    )
  );

  it.effect(
    "should fail to remove the team owner",
    Effect.fn(
      function* () {
        // Bruno is Owner of frens team, Austin (Admin) tries to remove him
        const mutatorResult = yield* runMutator(teamMemberClientMutators.remove, {
          args: {
            teamSlug: "frens",
            memberId: BRUNO_MEMBER_ID,
          },
          ctx: {
            memberId: AUSTIN_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: AUSTIN_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: "Cannot remove the team owner" }))
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true }))
    )
  );
});

describe("[zero.client] teamMember.updateRole", () => {
  it.effect(
    "should update member role",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        // Bruno is owner, update Austin's role to Member (Austin is currently Admin in bruno-and-fabia)
        const mutatorResult = yield* runMutator(teamMemberClientMutators.updateRole, {
          args: {
            teamSlug: "bruno-and-fabia",
            memberId: AUSTIN_MEMBER_ID,
            role: "Member",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const updatedMember = yield* db.teamMember
          .findFirst({
            where: {
              memberId: AUSTIN_MEMBER_ID,
              team: { slug: "bruno-and-fabia" },
            },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(updatedMember.role).toBe("Member");
      },
      Effect.provide(createAllDbsLayer({ seed: true }))
    )
  );

  it.effect(
    "should fail to change own role",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(teamMemberClientMutators.updateRole, {
          args: {
            teamSlug: "bruno-and-fabia",
            memberId: BRUNO_MEMBER_ID,
            role: "Member",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(
          Exit.fail(new NoActionsOnYourselfException({ message: "Cannot change your own role" }))
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true }))
    )
  );

  it.effect(
    "should fail for invalid role",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(teamMemberClientMutators.updateRole, {
          args: {
            teamSlug: "bruno-and-fabia",
            memberId: AUSTIN_MEMBER_ID,
            role: "SuperAdmin", // Invalid role
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(
          Exit.fail(
            new InvalidArgumentException({
              message: "Invalid role. Only Member or Admin roles can be set",
              argumentName: "role",
            })
          )
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true }))
    )
  );
});

describe("[zero.client] teamMember.subscribe", () => {
  it.effect(
    "should subscribe member to team",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        // Bruno subscribes to bruno-and-fabia
        const mutatorResult = yield* runMutator(teamMemberClientMutators.subscribe, {
          args: {
            teamSlug: "bruno-and-fabia",
            memberId: BRUNO_MEMBER_ID,
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const subscribedMember = yield* db.teamMember
          .findFirst({
            where: {
              memberId: BRUNO_MEMBER_ID,
              team: { slug: "bruno-and-fabia" },
            },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(subscribedMember.subscribed).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true }))
    )
  );

  it.effect(
    "should fail if user is not a member of the team",
    Effect.fn(
      function* () {
        // Fabia is not in frens team
        const mutatorResult = yield* runMutator(teamMemberClientMutators.subscribe, {
          args: {
            teamSlug: "frens",
            memberId: FABIA_MEMBER_ID,
          },
          ctx: {
            memberId: FABIA_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: FABIA_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true }))
    )
  );
});

describe("[zero.client] teamMember.unsubscribe", () => {
  it.effect(
    "should unsubscribe member from team",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        // First, let's set Bruno as subscribed
        yield* db.teamMember.updateMany({
          where: {
            memberId: BRUNO_MEMBER_ID,
            team: { slug: "bruno-and-fabia" },
          },
          data: { subscribed: true },
        });

        const mutatorResult = yield* runMutator(teamMemberClientMutators.unsubscribe, {
          args: {
            teamSlug: "bruno-and-fabia",
            memberId: BRUNO_MEMBER_ID,
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const unsubscribedMember = yield* db.teamMember
          .findFirst({
            where: {
              memberId: BRUNO_MEMBER_ID,
              team: { slug: "bruno-and-fabia" },
            },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(unsubscribedMember.subscribed).toBe(false);
      },
      Effect.provide(createAllDbsLayer({ seed: true }))
    )
  );

  it.effect(
    "should fail if user is not a member of the team",
    Effect.fn(
      function* () {
        // Fabia is not in frens team
        const mutatorResult = yield* runMutator(teamMemberClientMutators.unsubscribe, {
          args: {
            teamSlug: "frens",
            memberId: FABIA_MEMBER_ID,
          },
          ctx: {
            memberId: FABIA_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: FABIA_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true }))
    )
  );
});

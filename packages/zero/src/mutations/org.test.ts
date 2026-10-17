import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect, Equal, Exit, Option } from "effect";
import { NoSuchElementException } from "effect/Cause";
import { AUSTIN_CTX, createAllDbsLayer, FABIA_CTX, runMutator } from "#__test__/index";
import {
  InvalidArgumentException,
  NoActionsOnYourselfException,
  NotAllowedException,
} from "#effect/errors";
import { orgClientMutators } from "#mutations/index";

describe("[zero.client] org.update", () => {
  it.effect(
    "should update organization name when user is admin",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        // Bruno is owner (admin)
        const mutatorResult = yield* runMutator(orgClientMutators.update, {
          args: { name: "Reintersect Updated" },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const updatedOrg = yield* db.organization
          .findFirst({
            where: { id: REINTERSECT_ORG_ID },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(updatedOrg.name).toBe("Reintersect Updated");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail when user is not admin",
    Effect.fn(
      function* () {
        // Fabia is member, not admin
        const mutatorResult = yield* runMutator(orgClientMutators.update, {
          args: { name: "Hacked Org Name" },
          ctx: {
            memberId: FABIA_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: FABIA_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should trim organization name",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const mutatorResult = yield* runMutator(orgClientMutators.update, {
          args: { name: "  Trimmed Org Name  " },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const updatedOrg = yield* db.organization
          .findFirst({
            where: { id: REINTERSECT_ORG_ID },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(updatedOrg.name).toBe("Trimmed Org Name");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] org.removeMember", () => {
  for (const actorRole of ["admin", "owner"] as const) {
    it.effect(
      `rejects ${actorRole} removing a workspace owner`,
      Effect.fn(
        function* () {
          const db = yield* PrismaService;

          yield* db.member.update({
            where: { id: FABIA_MEMBER_ID },
            data: { role: actorRole },
          });

          const result = yield* runMutator(orgClientMutators.removeMember, {
            args: { memberId: BRUNO_MEMBER_ID },
            ctx: {
              memberId: FABIA_MEMBER_ID,
              orgId: REINTERSECT_ORG_ID,
              userId: FABIA_USER_ID,
            },
          }).pipe(Effect.exit);

          expect(result).toStrictEqual(
            Exit.fail(new NotAllowedException({ message: "Cannot remove the workspace owner" })),
          );

          const owner = yield* db.member.findUniqueOrThrow({
            where: { id: BRUNO_MEMBER_ID },
          });

          expect(owner.role).toBe("owner");
          expect(owner.deactivated).toBe(false);
        },
        Effect.provide(createAllDbsLayer({ seed: true })),
      ),
    );
  }

  it.effect(
    "should remove a member when user is admin",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const transferableTeamId = createId();
        const soleOwnerTeamId = createId();

        yield* db.team.create({
          data: {
            head: { create: { createdAt: new Date() } },
            id: transferableTeamId,
            name: "Transferable",
            emoji: "🔁",
            slug: `transferable-${transferableTeamId}`,
            orgId: REINTERSECT_ORG_ID,
            teamMembers: {
              create: [
                { id: createId(), memberId: FABIA_MEMBER_ID, role: "owner" },
                { id: createId(), memberId: AUSTIN_MEMBER_ID, role: "admin" },
                { id: createId(), memberId: BRUNO_MEMBER_ID, role: "member" },
              ],
            },
          },
        });
        yield* db.member.update({
          where: { id: AUSTIN_MEMBER_ID },
          data: { deactivated: true },
        });
        yield* db.team.create({
          data: {
            head: { create: { createdAt: new Date() } },
            id: soleOwnerTeamId,
            name: "Sole Owner",
            emoji: "🔒",
            slug: `sole-owner-${soleOwnerTeamId}`,
            orgId: REINTERSECT_ORG_ID,
            teamMembers: {
              create: { id: createId(), memberId: FABIA_MEMBER_ID, role: "owner" },
            },
          },
        });
        yield* db.teamMember.updateMany({
          where: { memberId: FABIA_MEMBER_ID },
          data: { notificationMode: "all" },
        });

        // Bruno is owner, remove Fabia
        const mutatorResult = yield* runMutator(orgClientMutators.removeMember, {
          args: { memberId: FABIA_MEMBER_ID },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const removedMember = yield* db.member
          .findFirst({
            where: { id: FABIA_MEMBER_ID },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(removedMember.deactivated).toBe(true);
        const removedOrdinaryMemberships = yield* db.teamMember.findMany({
          where: {
            memberId: FABIA_MEMBER_ID,
            role: { not: "owner" },
          },
          select: { disabled: true, notificationMode: true, role: true },
        });

        expect(removedOrdinaryMemberships.length).toBeGreaterThan(0);
        expect(
          removedOrdinaryMemberships.every(
            ({ disabled, notificationMode, role }) =>
              disabled && notificationMode === "all" && role === "member",
          ),
        ).toBe(true);
        expect(
          yield* db.teamMember.findMany({
            where: {
              memberId: FABIA_MEMBER_ID,
              role: "owner",
            },
            select: { disabled: true, notificationMode: true, teamId: true },
          }),
        ).toEqual(
          expect.arrayContaining([
            {
              disabled: false,
              notificationMode: "all",
              teamId: transferableTeamId,
            },
            {
              disabled: false,
              notificationMode: "all",
              teamId: soleOwnerTeamId,
            },
          ]),
        );
        expect(
          yield* db.teamMember.findUnique({
            where: {
              teamId_memberId: {
                teamId: transferableTeamId,
                memberId: AUSTIN_MEMBER_ID,
              },
            },
            select: { role: true },
          }),
        ).toEqual({ role: "admin" });
        expect(
          yield* db.teamMember.findUnique({
            where: {
              teamId_memberId: {
                teamId: transferableTeamId,
                memberId: BRUNO_MEMBER_ID,
              },
            },
            select: { role: true },
          }),
        ).toEqual({ role: "member" });
        expect(
          yield* db.team.findUnique({ where: { id: soleOwnerTeamId }, select: { id: true } }),
        ).toEqual({ id: soleOwnerTeamId });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail when trying to remove yourself",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(orgClientMutators.removeMember, {
          args: { memberId: BRUNO_MEMBER_ID },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(
          Exit.fail(new NoActionsOnYourselfException({ message: "Cannot remove yourself" })),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail when user is not admin",
    Effect.fn(
      function* () {
        // Fabia is member, not admin
        const mutatorResult = yield* runMutator(orgClientMutators.removeMember, {
          args: { memberId: AUSTIN_MEMBER_ID },
          ctx: {
            memberId: FABIA_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: FABIA_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] org.setMemberRole", () => {
  for (const actorRole of ["admin", "owner"] as const) {
    for (const role of ["admin", "member"] as const) {
      it.effect(
        `rejects ${actorRole} changing an owner's role to ${role}`,
        Effect.fn(
          function* () {
            const db = yield* PrismaService;

            yield* db.member.update({
              where: { id: FABIA_MEMBER_ID },
              data: { role: actorRole },
            });

            const result = yield* runMutator(orgClientMutators.setMemberRole, {
              args: { memberId: BRUNO_MEMBER_ID, role },
              ctx: {
                memberId: FABIA_MEMBER_ID,
                orgId: REINTERSECT_ORG_ID,
                userId: FABIA_USER_ID,
              },
            }).pipe(Effect.exit);

            expect(result).toStrictEqual(
              Exit.fail(new NotAllowedException({ message: "Cannot demote the workspace owner" })),
            );

            const owner = yield* db.member.findUniqueOrThrow({
              where: { id: BRUNO_MEMBER_ID },
            });

            expect(owner.role).toBe("owner");
          },
          Effect.provide(createAllDbsLayer({ seed: true })),
        ),
      );
    }
  }

  it.effect(
    "should set member role when user is admin",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        // Bruno is owner, change Fabia's role to admin
        const mutatorResult = yield* runMutator(orgClientMutators.setMemberRole, {
          args: { memberId: FABIA_MEMBER_ID, role: "admin" },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const updatedMember = yield* db.member
          .findFirst({
            where: { id: FABIA_MEMBER_ID },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(updatedMember.role).toBe("admin");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail when trying to change own role",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(orgClientMutators.setMemberRole, {
          args: { memberId: BRUNO_MEMBER_ID, role: "member" },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(
          Exit.fail(new NoActionsOnYourselfException({ message: "Cannot change your own role" })),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail for invalid role",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(orgClientMutators.setMemberRole, {
          args: { memberId: FABIA_MEMBER_ID, role: "superadmin" },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(
          Exit.fail(
            new InvalidArgumentException({ message: "Invalid role", argumentName: "role" }),
          ),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail when trying to set owner role",
    Effect.fn(
      function* () {
        // "owner" is not a valid role to set - only "admin" and "member" are allowed
        const mutatorResult = yield* runMutator(orgClientMutators.setMemberRole, {
          args: { memberId: FABIA_MEMBER_ID, role: "owner" },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(
          Exit.fail(
            new InvalidArgumentException({ message: "Invalid role", argumentName: "role" }),
          ),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail when user is not admin",
    Effect.fn(
      function* () {
        // Fabia is member, not admin
        const mutatorResult = yield* runMutator(orgClientMutators.setMemberRole, {
          args: { memberId: AUSTIN_MEMBER_ID, role: "admin" },
          ctx: {
            memberId: FABIA_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: FABIA_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] org.setCallSetting", () => {
  const austinCtx = {
    memberId: AUSTIN_MEMBER_ID,
    orgId: REINTERSECT_ORG_ID,
    userId: AUSTIN_USER_ID,
  };
  const fabiaCtx = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };
  const notAllowed = new NotAllowedException({
    message: "Only workspace admins and owners can change call settings.",
  });

  const readCallSettings = Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.organization.findUniqueOrThrow({
      where: { id: REINTERSECT_ORG_ID },
      select: { callRecapEmailsToGuests: true, callConsistencyChecks: true },
    });
  });

  it.effect(
    "lets a workspace admin turn guest recaps and consistency checks on",
    Effect.fn(
      function* () {
        const before = yield* readCallSettings;

        yield* runMutator(orgClientMutators.setCallSetting, {
          args: { setting: "recap_emails", enabled: true },
          ctx: austinCtx,
        });
        yield* runMutator(orgClientMutators.setCallSetting, {
          args: { setting: "consistency_checks", enabled: true },
          ctx: austinCtx,
        });

        expect(before).toStrictEqual({
          callRecapEmailsToGuests: false,
          callConsistencyChecks: false,
        });
        expect(yield* readCallSettings).toStrictEqual({
          callRecapEmailsToGuests: true,
          callConsistencyChecks: true,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "rejects members who are not admins or owners and leaves the settings alone",
    Effect.fn(
      function* () {
        const result = yield* runMutator(orgClientMutators.setCallSetting, {
          args: { setting: "recap_emails", enabled: true },
          ctx: fabiaCtx,
        }).pipe(Effect.exit);

        expect(Equal.equals(result, Exit.fail(notAllowed))).toBe(true);
        expect(yield* readCallSettings).toStrictEqual({
          callRecapEmailsToGuests: false,
          callConsistencyChecks: false,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "rejects an admin who has been deactivated",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.member.update({ where: { id: AUSTIN_MEMBER_ID }, data: { deactivated: true } });

        const result = yield* runMutator(orgClientMutators.setCallSetting, {
          args: { setting: "consistency_checks", enabled: true },
          ctx: austinCtx,
        }).pipe(Effect.exit);

        expect(Equal.equals(result, Exit.fail(notAllowed))).toBe(true);
        expect(yield* readCallSettings).toStrictEqual({
          callRecapEmailsToGuests: false,
          callConsistencyChecks: false,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] org.setPublicLinksEnabled", () => {
  const readPublicLinksEnabled = Effect.gen(function* () {
    const db = yield* PrismaService;

    const organization = yield* db.organization.findUniqueOrThrow({
      where: { id: REINTERSECT_ORG_ID },
      select: { publicLinksEnabled: true },
    });

    return organization.publicLinksEnabled;
  });

  it.effect(
    "lets a workspace admin turn public links off and back on",
    Effect.fn(
      function* () {
        const before = yield* readPublicLinksEnabled;

        yield* runMutator(orgClientMutators.setPublicLinksEnabled, {
          args: { enabled: false },
          ctx: AUSTIN_CTX,
        });

        const disabled = yield* readPublicLinksEnabled;

        yield* runMutator(orgClientMutators.setPublicLinksEnabled, {
          args: { enabled: true },
          ctx: AUSTIN_CTX,
        });

        expect([before, disabled, yield* readPublicLinksEnabled]).toStrictEqual([
          true,
          false,
          true,
        ]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "rejects members who are not admins or owners and leaves the setting alone",
    Effect.fn(
      function* () {
        const result = yield* runMutator(orgClientMutators.setPublicLinksEnabled, {
          args: { enabled: false },
          ctx: FABIA_CTX,
        }).pipe(Effect.exit);

        expect(
          Equal.equals(
            result,
            Exit.fail(
              new NotAllowedException({
                message: "Only workspace admins and owners can change public link settings.",
              }),
            ),
          ),
        ).toBe(true);
        expect(yield* readPublicLinksEnabled).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

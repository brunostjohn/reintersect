import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { Effect, Equal, Exit, Option } from "effect";
import { NoSuchElementException } from "effect/Cause";
import { BRUNO_CTX, createAllDbsLayer, runMutator, validParagraphContent } from "#__test__/index";
import { InvalidArgumentException } from "#effect/errors";
import { memberClientMutators, SETUP_ITEM_SLUGS, type SetupItemSlug } from "#mutations/index";

const DISMISSED_AT = 1_753_996_800_000;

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

describe("[zero.client] member.dismissSetupChecklist", () => {
  it.effect(
    "should record the dismissal on the calling member",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const dismissedAt = 1_753_996_800_000;

        const mutatorResult = yield* runMutator(memberClientMutators.dismissSetupChecklist, {
          args: { dismissedAt },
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

        expect(updatedMember.setupChecklistDismissedAt?.getTime()).toBe(dismissedAt);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail when the member row belongs to somebody else",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const mutatorResult = yield* runMutator(memberClientMutators.dismissSetupChecklist, {
          args: { dismissedAt: 1_753_996_800_000 },
          ctx: {
            memberId: FABIA_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new NoSuchElementException()));

        const untouchedMember = yield* db.member
          .findFirst({
            where: { id: FABIA_MEMBER_ID },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(untouchedMember.setupChecklistDismissedAt).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] member.completeSetupChecklist", () => {
  for (const proof of ["conversation", "chat message", "reply"] as const) {
    it.effect(
      `rejects missing evidence from General, then completes after a ${proof} there`,
      Effect.fn(
        function* () {
          const db = yield* PrismaService;

          const skippedItems = SETUP_ITEM_SLUGS.filter((slug) => slug !== "first-post");
          yield* db.member.update({
            where: { id: BRUNO_MEMBER_ID },
            data: { setupSkippedItems: skippedItems },
          });
          yield* db.team.update({ where: { id: FRENS_TEAM_ID }, data: { slug: "general" } });
          yield* db.teamMessageBoardPost.updateMany({
            where: { authorId: BRUNO_MEMBER_ID },
            data: { seeded: true },
          });
          yield* db.teamMessageBoardPostComment.updateMany({
            where: { authorId: BRUNO_MEMBER_ID },
            data: { authorId: FABIA_MEMBER_ID },
          });
          yield* db.teamMessageBoardPostComment.create({
            data: {
              teamId: ALL_HANDS_TEAM_ID,
              authorId: BRUNO_MEMBER_ID,
              content: validParagraphContent,
              filing: "pending",
            },
          });

          const rejected = yield* runMutator(memberClientMutators.completeSetupChecklist, {
            args: { completedAt: DISMISSED_AT, skippedItems },
            ctx: BRUNO_CTX,
          }).pipe(Effect.exit);

          expect(
            Equal.equals(
              rejected,
              Exit.fail(
                new InvalidArgumentException({
                  argumentName: "completedAt",
                  message: "A message in General is required to complete setup",
                }),
              ),
            ),
          ).toBe(true);
          expect(
            yield* db.member.count({ where: { setupChecklistCompletedAt: { not: null } } }),
          ).toBe(0);

          const saveProof = {
            conversation: db.teamMessageBoardPost.update({
              where: { id: testPostId(0) },
              data: { authorId: BRUNO_MEMBER_ID, seeded: false },
            }),
            "chat message": db.teamMessageBoardPostComment.create({
              data: {
                teamId: FRENS_TEAM_ID,
                authorId: BRUNO_MEMBER_ID,
                content: validParagraphContent,
                filing: "pending",
              },
            }),
            reply: db.teamMessageBoardPostComment.create({
              data: {
                postId: testPostId(0),
                teamId: FRENS_TEAM_ID,
                authorId: BRUNO_MEMBER_ID,
                content: validParagraphContent,
              },
            }),
          }[proof];

          yield* saveProof;
          yield* runMutator(memberClientMutators.completeSetupChecklist, {
            args: { completedAt: DISMISSED_AT, skippedItems },
            ctx: BRUNO_CTX,
          });

          expect(
            yield* db.member.findUnique({
              where: { id: BRUNO_MEMBER_ID },
              select: { setupChecklistCompletedAt: true },
            }),
          ).toEqual({ setupChecklistCompletedAt: new Date(DISMISSED_AT) });
        },
        Effect.provide(createAllDbsLayer({ seed: true })),
      ),
    );
  }

  it.effect(
    "requires a saved decision unless the decision item is skipped",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const skippedItems = SETUP_ITEM_SLUGS.filter((slug) => slug !== "decision");
        yield* db.member.update({
          where: { id: BRUNO_MEMBER_ID },
          data: { setupSkippedItems: skippedItems },
        });
        yield* db.teamMessageBoardPostDecision.updateMany({
          where: { resolvedById: BRUNO_MEMBER_ID },
          data: { resolvedById: FABIA_MEMBER_ID },
        });
        const rejected = yield* runMutator(memberClientMutators.completeSetupChecklist, {
          args: { completedAt: DISMISSED_AT, skippedItems },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(
          Equal.equals(
            rejected,
            Exit.fail(
              new InvalidArgumentException({
                argumentName: "completedAt",
                message: "A published decision is required to complete setup",
              }),
            ),
          ),
        ).toBe(true);
        expect(
          yield* db.member.count({ where: { setupChecklistCompletedAt: { not: null } } }),
        ).toBe(0);

        const runId = createId();
        const decisionId = createId();
        yield* db.teamMessageBoardPostDecisionRun.create({
          data: {
            id: runId,
            postId: testPostId(0),
            resultDecisionId: decisionId,
            status: "published",
          },
        });
        yield* db.teamMessageBoardPostDecision.create({
          data: {
            id: decisionId,
            postId: testPostId(0),
            sourceRunId: runId,
            titleText: "Setup decision",
            document: validParagraphContent,
            summaryText: "Setup decision",
            resolvedById: BRUNO_MEMBER_ID,
          },
        });
        yield* runMutator(memberClientMutators.completeSetupChecklist, {
          args: { completedAt: DISMISSED_AT, skippedItems },
          ctx: BRUNO_CTX,
        });

        expect(
          yield* db.member.findUnique({
            where: { id: BRUNO_MEMBER_ID },
            select: { setupChecklistCompletedAt: true },
          }),
        ).toEqual({ setupChecklistCompletedAt: new Date(DISMISSED_AT) });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "records completion once and preserves it through manual dismissal and restoration",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.member.update({
          where: { id: BRUNO_MEMBER_ID },
          data: { setupSkippedItems: [...SETUP_ITEM_SLUGS] },
        });
        yield* runMutator(memberClientMutators.completeSetupChecklist, {
          args: { completedAt: DISMISSED_AT, skippedItems: SETUP_ITEM_SLUGS },
          ctx: BRUNO_CTX,
        });
        yield* runMutator(memberClientMutators.completeSetupChecklist, {
          args: { completedAt: DISMISSED_AT + 1, skippedItems: SETUP_ITEM_SLUGS },
          ctx: BRUNO_CTX,
        });
        yield* runMutator(memberClientMutators.dismissSetupChecklist, {
          args: { dismissedAt: DISMISSED_AT + 2 },
          ctx: BRUNO_CTX,
        });
        yield* runMutator(memberClientMutators.restoreSetupChecklist, { args: {}, ctx: BRUNO_CTX });

        expect(
          yield* db.member.findUnique({
            where: { id: BRUNO_MEMBER_ID },
            select: {
              setupChecklistCompletedAt: true,
              setupChecklistDismissedAt: true,
              setupSkippedItems: true,
            },
          }),
        ).toEqual({
          setupChecklistCompletedAt: new Date(DISMISSED_AT),
          setupChecklistDismissedAt: null,
          setupSkippedItems: [...SETUP_ITEM_SLUGS],
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "keeps a manual dismissal separate from completion",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* runMutator(memberClientMutators.dismissSetupChecklist, {
          args: { dismissedAt: DISMISSED_AT },
          ctx: BRUNO_CTX,
        });
        yield* runMutator(memberClientMutators.completeSetupChecklist, {
          args: { completedAt: DISMISSED_AT + 1, skippedItems: SETUP_ITEM_SLUGS },
          ctx: BRUNO_CTX,
        });

        expect(
          yield* db.member.findUnique({
            where: { id: BRUNO_MEMBER_ID },
            select: { setupChecklistCompletedAt: true, setupChecklistDismissedAt: true },
          }),
        ).toEqual({
          setupChecklistCompletedAt: null,
          setupChecklistDismissedAt: new Date(DISMISSED_AT),
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "rejects another member or workspace without recording completion",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* Effect.forEach(
          [
            { ...BRUNO_CTX, memberId: FABIA_MEMBER_ID },
            { ...BRUNO_CTX, orgId: "other-workspace" },
          ],
          Effect.fnUntraced(function* (ctx) {
            const result = yield* runMutator(memberClientMutators.completeSetupChecklist, {
              args: { completedAt: DISMISSED_AT, skippedItems: SETUP_ITEM_SLUGS },
              ctx,
            }).pipe(Effect.exit);

            expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
          }),
        );
        expect(
          yield* db.member.count({ where: { setupChecklistCompletedAt: { not: null } } }),
        ).toBe(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] member.restoreSetupChecklist", () => {
  it.effect(
    "should clear the dismissal on the calling member",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.member.update({
          where: { id: BRUNO_MEMBER_ID },
          data: { setupChecklistDismissedAt: new Date(DISMISSED_AT) },
        });

        const mutatorResult = yield* runMutator(memberClientMutators.restoreSetupChecklist, {
          args: {},
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const restoredMember = yield* db.member
          .findFirst({
            where: { id: BRUNO_MEMBER_ID },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(restoredMember.setupChecklistDismissedAt).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail when the member row belongs to somebody else",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.member.update({
          where: { id: FABIA_MEMBER_ID },
          data: { setupChecklistDismissedAt: new Date(DISMISSED_AT) },
        });

        const mutatorResult = yield* runMutator(memberClientMutators.restoreSetupChecklist, {
          args: {},
          ctx: {
            memberId: FABIA_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new NoSuchElementException()));

        const untouchedMember = yield* db.member
          .findFirst({
            where: { id: FABIA_MEMBER_ID },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(untouchedMember.setupChecklistDismissedAt?.getTime()).toBe(DISMISSED_AT);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] member.skipSetupItem", () => {
  it.effect(
    "should append the slug to the calling member's skipped items",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const mutatorResult = yield* runMutator(memberClientMutators.skipSetupItem, {
          args: { slug: "invite" },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const skippedMember = yield* db.member
          .findFirst({
            where: { id: BRUNO_MEMBER_ID },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(skippedMember.setupSkippedItems).toStrictEqual(["invite"]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should keep one entry when the same slug is skipped twice",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* runMutator(memberClientMutators.skipSetupItem, {
          args: { slug: "domain" },
          ctx: BRUNO_CTX,
        });

        const repeatResult = yield* runMutator(memberClientMutators.skipSetupItem, {
          args: { slug: "domain" },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(repeatResult).toStrictEqual(Exit.succeed(undefined));

        const skippedMember = yield* db.member
          .findFirst({
            where: { id: BRUNO_MEMBER_ID },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(skippedMember.setupSkippedItems).toStrictEqual(["domain"]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should reject a slug outside the setup checklist",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const mutatorResult = yield* runMutator(memberClientMutators.skipSetupItem, {
          args: { slug: "not-a-setup-item" as SetupItemSlug },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(Exit.isFailure(mutatorResult)).toBe(true);

        const untouchedMember = yield* db.member
          .findFirst({
            where: { id: BRUNO_MEMBER_ID },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(untouchedMember.setupSkippedItems).toStrictEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] member.unskipSetupItem", () => {
  it.effect(
    "should remove only the named slug",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.member.update({
          where: { id: BRUNO_MEMBER_ID },
          data: { setupSkippedItems: ["invite", "domain"] },
        });

        const mutatorResult = yield* runMutator(memberClientMutators.unskipSetupItem, {
          args: { slug: "invite" },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const unskippedMember = yield* db.member
          .findFirst({
            where: { id: BRUNO_MEMBER_ID },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(unskippedMember.setupSkippedItems).toStrictEqual(["domain"]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should leave the skipped items alone when the slug is absent",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.member.update({
          where: { id: BRUNO_MEMBER_ID },
          data: { setupSkippedItems: ["domain"] },
        });

        const mutatorResult = yield* runMutator(memberClientMutators.unskipSetupItem, {
          args: { slug: "invite" },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const untouchedMember = yield* db.member
          .findFirst({
            where: { id: BRUNO_MEMBER_ID },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(untouchedMember.setupSkippedItems).toStrictEqual(["domain"]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] member.setAgentInitiationsEnabled", () => {
  it.effect(
    "should turn the calling member's initiations off and back on",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const turnedOff = yield* runMutator(memberClientMutators.setAgentInitiationsEnabled, {
          args: { enabled: false },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(turnedOff).toStrictEqual(Exit.succeed(undefined));
        expect(
          yield* db.member
            .findFirst({ where: { id: BRUNO_MEMBER_ID } })
            .pipe(Effect.andThen(Option.fromNullable)),
        ).toMatchObject({ agentInitiationsEnabled: false });

        const turnedOn = yield* runMutator(memberClientMutators.setAgentInitiationsEnabled, {
          args: { enabled: true },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(turnedOn).toStrictEqual(Exit.succeed(undefined));
        expect(
          yield* db.member
            .findFirst({ where: { id: BRUNO_MEMBER_ID } })
            .pipe(Effect.andThen(Option.fromNullable)),
        ).toMatchObject({ agentInitiationsEnabled: true });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail when the member row belongs to somebody else",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const mutatorResult = yield* runMutator(memberClientMutators.setAgentInitiationsEnabled, {
          args: { enabled: false },
          ctx: {
            memberId: FABIA_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new NoSuchElementException()));

        const untouchedMember = yield* db.member
          .findFirst({
            where: { id: FABIA_MEMBER_ID },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(untouchedMember.agentInitiationsEnabled).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

import { describe, expect, it } from "@effect/vitest";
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
import { Effect } from "effect";
import { createAllDbsLayer, runZQL } from "#__test__/index";
import { orgQueries } from "#queries/orgs";

const ctx = {
  memberId: FABIA_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: FABIA_USER_ID,
};

describe("orgs.orgMembers search", () => {
  it.effect(
    "finds an older matching member before limiting and preserves multi-term search",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.member.update({
          where: { id: BRUNO_MEMBER_ID },
          data: { createdAt: new Date("2200-01-01T00:00:00Z") },
        });
        yield* db.member.update({
          where: { id: AUSTIN_MEMBER_ID },
          data: { createdAt: new Date("2100-01-01T00:00:00Z") },
        });
        const otherWorkspace = yield* db.organization.create({ data: { name: "Search outsider" } });
        const outsider = yield* db.member.create({
          data: {
            organizationId: otherWorkspace.id,
            userId: AUSTIN_USER_ID,
            role: "member",
            createdAt: new Date("2300-01-01T00:00:00Z"),
          },
        });
        yield* db.actor.create({
          data: { id: outsider.id, kind: "member", memberId: outsider.id },
        });

        yield* Effect.forEach(
          ["austin", "  aUsTiN   PoWeRs  ", "austin@reintersect.com"],
          (search) =>
            Effect.gen(function* () {
              const members = yield* runZQL(
                orgQueries.orgMembers.fn({ args: { search, limit: 1 }, ctx }),
              );

              expect(members.map(({ id }) => id)).toEqual([AUSTIN_MEMBER_ID]);
              expect(members[0]?.user?.id).toBe(AUSTIN_USER_ID);
            }),
        );

        const noMatch = yield* runZQL(
          orgQueries.orgMembers.fn({ args: { search: "no-such-profile-92817", limit: 1 }, ctx }),
        );
        const splitAcrossUsers = yield* runZQL(
          orgQueries.orgMembers.fn({ args: { search: "Austin Bruno", limit: 1 }, ctx }),
        );

        expect(noMatch).toEqual([]);
        expect(splitAcrossUsers).toEqual([]);

        const unbounded = yield* runZQL(
          orgQueries.orgMembers.fn({ args: { search: "austin" }, ctx }),
        );
        expect(unbounded.map(({ id }) => id)).toEqual([AUSTIN_MEMBER_ID]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "excludes incomplete and deactivated profiles before the limit, including blank search",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.member.update({
          where: { id: BRUNO_MEMBER_ID },
          data: { createdAt: new Date("2200-01-01T00:00:00Z") },
        });
        yield* db.member.update({
          where: { id: AUSTIN_MEMBER_ID },
          data: { createdAt: new Date("2100-01-01T00:00:00Z") },
        });
        yield* db.user.update({
          where: { id: BRUNO_USER_ID },
          data: { firstName: null, email: "incomplete-profile@member-search.test" },
        });

        yield* Effect.forEach([undefined, "", "   "], (search) =>
          Effect.gen(function* () {
            const members = yield* runZQL(
              orgQueries.orgMembers.fn({ args: { search, limit: 1 }, ctx }),
            );

            expect(members.map(({ id }) => id)).toEqual([AUSTIN_MEMBER_ID]);
          }),
        );

        const incompleteMatch = yield* runZQL(
          orgQueries.orgMembers.fn({
            args: { search: "incomplete-profile@member-search.test", limit: 1 },
            ctx,
          }),
        );
        expect(incompleteMatch).toEqual([]);

        yield* db.user.update({
          where: { id: BRUNO_USER_ID },
          data: { firstName: "Bruno", lastName: null },
        });
        const incompleteLastName = yield* runZQL(
          orgQueries.orgMembers.fn({
            args: { search: "incomplete-profile@member-search.test", limit: 1 },
            ctx,
          }),
        );
        expect(incompleteLastName).toEqual([]);

        yield* db.member.update({
          where: { id: AUSTIN_MEMBER_ID },
          data: { deactivated: true },
        });
        const deactivatedMatch = yield* runZQL(
          orgQueries.orgMembers.fn({ args: { search: "austin", limit: 1 }, ctx }),
        );
        expect(deactivatedMatch).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

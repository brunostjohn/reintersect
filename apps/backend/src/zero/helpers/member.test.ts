// @ts-expect-error: vitest exists at runtime
import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_AND_FABIA_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  FRENS_TEAM_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL } from "@/__test__";
import { builder } from "@/zero/builder";
import { isActive, isAdminOrOwner, isMember, isMemberFull } from "@/zero/helpers";

describe("isActive", () => {
  it.effect(
    "should filter active members with named users via whereExists",
    Effect.fn(
      function* () {
        const result = yield* runZQL(
          builder.teamMember
            .where("memberId", "=", BRUNO_MEMBER_ID)
            .whereExists("member", isActive),
        );

        expect(result.length).toBeGreaterThan(0);
        for (const tm of result) {
          expect(tm.memberId).toBe(BRUNO_MEMBER_ID);
        }
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "should not return deactivated members",
    Effect.fn(
      function* () {
        const result = yield* runZQL(
          builder.teamMember
            .where("memberId", "=", "nonexistent-member-id")
            .whereExists("member", isActive),
        );

        expect(result).toHaveLength(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("isMember", () => {
  const brunoCtx = { memberId: BRUNO_MEMBER_ID, userId: BRUNO_USER_ID };
  const fabiaCtx = { memberId: FABIA_MEMBER_ID, userId: FABIA_USER_ID };
  const wrongCtx = { memberId: BRUNO_MEMBER_ID, userId: FABIA_USER_ID };

  it.effect(
    "should return teamMember when memberId and userId match",
    Effect.fn(
      function* () {
        const result = yield* runZQL(
          builder.teamMember
            .where("teamId", "=", FRENS_TEAM_ID)
            .whereExists("member", isMember(brunoCtx), { scalar: true }),
        );

        expect(result).toHaveLength(1);
        expect(result[0]?.memberId).toBe(BRUNO_MEMBER_ID);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should not return teamMember when userId does not match member",
    Effect.fn(
      function* () {
        const result = yield* runZQL(
          builder.teamMember
            .where("teamId", "=", FRENS_TEAM_ID)
            .whereExists("member", isMember(wrongCtx), { scalar: true }),
        );

        expect(result).toHaveLength(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should work for Fabia in Bruno and Fabia team",
    Effect.fn(
      function* () {
        const result = yield* runZQL(
          builder.teamMember
            .where("teamId", "=", BRUNO_AND_FABIA_TEAM_ID)
            .whereExists("member", isMember(fabiaCtx), { scalar: true }),
        );

        expect(result).toHaveLength(1);
        expect(result[0]?.memberId).toBe(FABIA_MEMBER_ID);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("isMemberFull", () => {
  const brunoCtx = {
    memberId: BRUNO_MEMBER_ID,
    userId: BRUNO_USER_ID,
    orgId: REINTERSECT_ORG_ID,
  };
  const wrongOrgCtx = {
    memberId: BRUNO_MEMBER_ID,
    userId: BRUNO_USER_ID,
    orgId: "wrong-org-id",
  };

  it.effect(
    "should return teamMember when all context fields match",
    Effect.fn(
      function* () {
        const result = yield* runZQL(
          builder.teamMember
            .where("teamId", "=", FRENS_TEAM_ID)
            .whereExists("member", isMemberFull(brunoCtx), { scalar: true }),
        );

        expect(result).toHaveLength(1);
        expect(result[0]?.memberId).toBe(BRUNO_MEMBER_ID);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should not return teamMember when orgId does not match",
    Effect.fn(
      function* () {
        const result = yield* runZQL(
          builder.teamMember
            .where("teamId", "=", FRENS_TEAM_ID)
            .whereExists("member", isMemberFull(wrongOrgCtx), { scalar: true }),
        );

        expect(result).toHaveLength(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("isAdminOrOwner", () => {
  const brunoCtx = { memberId: BRUNO_MEMBER_ID };
  const austinCtx = { memberId: AUSTIN_MEMBER_ID };
  const fabiaCtx = { memberId: FABIA_MEMBER_ID };

  it.effect(
    "should return org for owner members",
    Effect.fn(
      function* () {
        const result = yield* runZQL(
          builder.organization
            .where("id", "=", REINTERSECT_ORG_ID)
            .whereExists("members", isAdminOrOwner(brunoCtx), { scalar: true }),
        );

        expect(result).toHaveLength(1);
        expect(result[0]?.id).toBe(REINTERSECT_ORG_ID);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should return org for admin members",
    Effect.fn(
      function* () {
        const result = yield* runZQL(
          builder.organization
            .where("id", "=", REINTERSECT_ORG_ID)
            .whereExists("members", isAdminOrOwner(austinCtx), { scalar: true }),
        );

        expect(result).toHaveLength(1);
        expect(result[0]?.id).toBe(REINTERSECT_ORG_ID);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should not return org for regular members",
    Effect.fn(
      function* () {
        const result = yield* runZQL(
          builder.organization
            .where("id", "=", REINTERSECT_ORG_ID)
            .whereExists("members", isAdminOrOwner(fabiaCtx), { scalar: true }),
        );

        expect(result).toHaveLength(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

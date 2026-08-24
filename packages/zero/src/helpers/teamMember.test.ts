import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_TEAM_ID,
  FABIA_USER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL } from "#__test__/index";
import { builder } from "#builder";
import {
  isActiveTeamMember,
  isActiveTeamMemberBySession,
  isTeamMember,
  isTeamMemberFull,
} from "#helpers/index";

describe("isActiveTeamMember", () => {
  const queryAustinMemberships = () =>
    runZQL(isActiveTeamMember(builder.teamMember.where("memberId", "=", AUSTIN_MEMBER_ID)));

  it.effect(
    "returns enabled members who have completed onboarding",
    Effect.fn(
      function* () {
        const result = yield* queryAustinMemberships();

        expect(result.length).toBeGreaterThan(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect("hides disabled members", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* db.teamMember.updateMany({
        where: { memberId: AUSTIN_MEMBER_ID },
        data: { disabled: true },
      });

      const result = yield* queryAustinMemberships();

      expect(result).toHaveLength(0);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("hides deactivated members", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* db.member.update({
        where: { id: AUSTIN_MEMBER_ID },
        data: { deactivated: true },
      });

      const result = yield* queryAustinMemberships();

      expect(result).toHaveLength(0);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("hides members who have not completed onboarding", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* db.user.update({
        where: { id: AUSTIN_USER_ID },
        data: { firstName: null, lastName: null },
      });

      const result = yield* queryAustinMemberships();

      expect(result).toHaveLength(0);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("isTeamMember", () => {
  const brunoCtx = { memberId: BRUNO_MEMBER_ID };
  const fabiaCtx = { memberId: FABIA_MEMBER_ID };

  it.effect(
    "should return team when member has access",
    Effect.fn(
      function* () {
        const result = yield* runZQL(
          builder.team
            .where("id", "=", FRENS_TEAM_ID)
            .whereExists("teamMembers", isTeamMember(brunoCtx)),
        );

        expect(result).toHaveLength(1);
        expect(result[0]?.id).toBe(FRENS_TEAM_ID);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "should not return team when user lacks team membership",
    Effect.fn(
      function* () {
        const result = yield* runZQL(
          builder.team
            .where("id", "=", FRENS_TEAM_ID)
            .whereExists("teamMembers", isTeamMember(fabiaCtx)),
        );

        expect(result).toHaveLength(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should return team from shared team for both members",
    Effect.fn(
      function* () {
        const brunoResult = yield* runZQL(
          builder.team
            .where("id", "=", ALL_HANDS_TEAM_ID)
            .whereExists("teamMembers", isTeamMember(brunoCtx)),
        );
        const fabiaResult = yield* runZQL(
          builder.team
            .where("id", "=", ALL_HANDS_TEAM_ID)
            .whereExists("teamMembers", isTeamMember(fabiaCtx)),
        );

        expect(brunoResult).toHaveLength(1);
        expect(fabiaResult).toHaveLength(1);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should not return another users private team",
    Effect.fn(
      function* () {
        const result = yield* runZQL(
          builder.team
            .where("id", "=", FABIA_TEAM_ID)
            .whereExists("teamMembers", isTeamMember(brunoCtx)),
        );

        expect(result).toHaveLength(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("isTeamMemberFull", () => {
  const brunoCtx = {
    memberId: BRUNO_MEMBER_ID,
    userId: BRUNO_USER_ID,
    orgId: REINTERSECT_ORG_ID,
  };
  const fabiaCtx = {
    memberId: FABIA_MEMBER_ID,
    userId: FABIA_USER_ID,
    orgId: REINTERSECT_ORG_ID,
  };
  const wrongUserCtx = {
    memberId: BRUNO_MEMBER_ID,
    userId: FABIA_USER_ID,
    orgId: REINTERSECT_ORG_ID,
  };
  const wrongOrgCtx = {
    memberId: BRUNO_MEMBER_ID,
    userId: BRUNO_USER_ID,
    orgId: "wrong-org-id",
  };

  it.effect(
    "should return team when full context matches",
    Effect.fn(
      function* () {
        const result = yield* runZQL(
          builder.team
            .where("id", "=", FRENS_TEAM_ID)
            .whereExists("teamMembers", isTeamMemberFull(brunoCtx)),
        );

        expect(result).toHaveLength(1);
        expect(result[0]?.id).toBe(FRENS_TEAM_ID);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "should not return team when userId does not match memberId",
    Effect.fn(
      function* () {
        const result = yield* runZQL(
          builder.team
            .where("id", "=", FRENS_TEAM_ID)
            .whereExists("teamMembers", isTeamMemberFull(wrongUserCtx)),
        );

        expect(result).toHaveLength(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should not return team when orgId does not match",
    Effect.fn(
      function* () {
        const result = yield* runZQL(
          builder.team
            .where("id", "=", FRENS_TEAM_ID)
            .whereExists("teamMembers", isTeamMemberFull(wrongOrgCtx)),
        );

        expect(result).toHaveLength(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should return team from shared team when context is valid",
    Effect.fn(
      function* () {
        const brunoResult = yield* runZQL(
          builder.team
            .where("id", "=", ALL_HANDS_TEAM_ID)
            .whereExists("teamMembers", isTeamMemberFull(brunoCtx)),
        );
        const fabiaResult = yield* runZQL(
          builder.team
            .where("id", "=", ALL_HANDS_TEAM_ID)
            .whereExists("teamMembers", isTeamMemberFull(fabiaCtx)),
        );

        expect(brunoResult).toHaveLength(1);
        expect(fabiaResult).toHaveLength(1);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should not return private team for non-member",
    Effect.fn(
      function* () {
        const result = yield* runZQL(
          builder.team
            .where("id", "=", BRUNO_TEAM_ID)
            .whereExists("teamMembers", isTeamMemberFull(fabiaCtx)),
        );

        expect(result).toHaveLength(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("isActiveTeamMemberBySession", () => {
  const brunoCtx = {
    memberId: BRUNO_MEMBER_ID,
    userId: BRUNO_USER_ID,
    orgId: REINTERSECT_ORG_ID,
  };
  const fabiaCtx = {
    memberId: FABIA_MEMBER_ID,
    userId: FABIA_USER_ID,
    orgId: REINTERSECT_ORG_ID,
  };
  const austinCtx = {
    memberId: AUSTIN_MEMBER_ID,
    userId: AUSTIN_USER_ID,
    orgId: REINTERSECT_ORG_ID,
  };
  const wrongUserCtx = {
    memberId: BRUNO_MEMBER_ID,
    userId: FABIA_USER_ID,
    orgId: REINTERSECT_ORG_ID,
  };
  const wrongOrgCtx = {
    memberId: BRUNO_MEMBER_ID,
    userId: BRUNO_USER_ID,
    orgId: "wrong-org-id",
  };

  it.effect(
    "should validate active team member via session fields",
    Effect.fn(
      function* () {
        const result = yield* runZQL(
          builder.team
            .where("id", "=", FRENS_TEAM_ID)
            .whereExists("teamMembers", isActiveTeamMemberBySession(brunoCtx)),
        );

        expect(result).toHaveLength(1);
        expect(result[0]?.id).toBe(FRENS_TEAM_ID);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "should not return team for user without team membership",
    Effect.fn(
      function* () {
        const result = yield* runZQL(
          builder.team
            .where("id", "=", FRENS_TEAM_ID)
            .whereExists("teamMembers", isActiveTeamMemberBySession(fabiaCtx)),
        );

        expect(result).toHaveLength(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should not return team when userId does not match memberId",
    Effect.fn(
      function* () {
        const result = yield* runZQL(
          builder.team
            .where("id", "=", FRENS_TEAM_ID)
            .whereExists("teamMembers", isActiveTeamMemberBySession(wrongUserCtx)),
        );

        expect(result).toHaveLength(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should not return team when orgId does not match",
    Effect.fn(
      function* () {
        const result = yield* runZQL(
          builder.team
            .where("id", "=", FRENS_TEAM_ID)
            .whereExists("teamMembers", isActiveTeamMemberBySession(wrongOrgCtx)),
        );

        expect(result).toHaveLength(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should return team from shared team for all members",
    Effect.fn(
      function* () {
        const brunoResult = yield* runZQL(
          builder.team
            .where("id", "=", ALL_HANDS_TEAM_ID)
            .whereExists("teamMembers", isActiveTeamMemberBySession(brunoCtx)),
        );
        const fabiaResult = yield* runZQL(
          builder.team
            .where("id", "=", ALL_HANDS_TEAM_ID)
            .whereExists("teamMembers", isActiveTeamMemberBySession(fabiaCtx)),
        );
        const austinResult = yield* runZQL(
          builder.team
            .where("id", "=", ALL_HANDS_TEAM_ID)
            .whereExists("teamMembers", isActiveTeamMemberBySession(austinCtx)),
        );

        expect(brunoResult).toHaveLength(1);
        expect(fabiaResult).toHaveLength(1);
        expect(austinResult).toHaveLength(1);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should not return private team for non-member",
    Effect.fn(
      function* () {
        const result = yield* runZQL(
          builder.team
            .where("id", "=", BRUNO_TEAM_ID)
            .whereExists("teamMembers", isActiveTeamMemberBySession(fabiaCtx)),
        );

        expect(result).toHaveLength(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should return private team for owner",
    Effect.fn(
      function* () {
        const result = yield* runZQL(
          builder.team
            .where("id", "=", BRUNO_TEAM_ID)
            .whereExists("teamMembers", isActiveTeamMemberBySession(brunoCtx)),
        );

        expect(result).toHaveLength(1);
        expect(result[0]?.name).toBe("Bruno Only");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

// @ts-expect-error: vitest exists at runtime
import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_AND_FABIA_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_TEAM_ID,
  FABIA_USER_ID,
  FRENS_TEAM_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL } from "@/__test__";
import { builder } from "@/zero/builder";
import {
  hasAccess,
  hasAccessFull,
  inAccessiblePostFull,
  isAdminOrOwner,
  isMemberFull,
  isTeamMember,
  isTeamMemberFull,
  isUser,
} from "@/zero/helpers";

describe("Authorization Chain Integration", () => {
  const brunoSimple = { memberId: BRUNO_MEMBER_ID };
  const fabiaSimple = { memberId: FABIA_MEMBER_ID };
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
  const mismatchedCtx = {
    memberId: BRUNO_MEMBER_ID,
    userId: FABIA_USER_ID,
    orgId: REINTERSECT_ORG_ID,
  };
  const wrongOrgCtx = {
    memberId: BRUNO_MEMBER_ID,
    userId: BRUNO_USER_ID,
    orgId: "wrong-org-id",
  };
  const nonexistentCtx = {
    memberId: "nonexistent-member-id",
    userId: "nonexistent-user-id",
    orgId: REINTERSECT_ORG_ID,
  };

  describe("user -> member -> teamMember -> team chain (simple)", () => {
    it.effect(
      "Bruno (owner) can access Frens team with simple context",
      Effect.fn(
        function* () {
          const result = yield* runZQL(
            builder.team
              .where("id", "=", FRENS_TEAM_ID)
              .whereExists("teamMembers", isTeamMember(brunoSimple)),
          );

          expect(result).toHaveLength(1);
          expect(result[0]?.name).toBe("Frens");
        },
        Effect.provide(createAllDbsLayer({ seed: true })),
      ),
      { timeout: 30_000 },
    );

    it.effect(
      "Fabia (member) cannot access Frens team",
      Effect.fn(
        function* () {
          const result = yield* runZQL(
            builder.team
              .where("id", "=", FRENS_TEAM_ID)
              .whereExists("teamMembers", isTeamMember(fabiaSimple)),
          );

          expect(result).toHaveLength(0);
        },
        Effect.provide(createAllDbsLayer({ seed: true })),
      ),
    );

    it.effect(
      "Both Bruno and Fabia can access shared Bruno and Fabia team",
      Effect.fn(
        function* () {
          const brunoResult = yield* runZQL(
            builder.team
              .where("id", "=", BRUNO_AND_FABIA_TEAM_ID)
              .whereExists("teamMembers", isTeamMember(brunoSimple)),
          );
          const fabiaResult = yield* runZQL(
            builder.team
              .where("id", "=", BRUNO_AND_FABIA_TEAM_ID)
              .whereExists("teamMembers", isTeamMember(fabiaSimple)),
          );

          expect(brunoResult).toHaveLength(1);
          expect(fabiaResult).toHaveLength(1);
          expect(brunoResult[0]?.name).toBe("Bruno and Fabia");
        },
        Effect.provide(createAllDbsLayer({ seed: true })),
      ),
    );

    it.effect(
      "Neither Bruno nor Fabia can access each others private team",
      Effect.fn(
        function* () {
          const brunoAccessFabiaTeam = yield* runZQL(
            builder.team
              .where("id", "=", FABIA_TEAM_ID)
              .whereExists("teamMembers", isTeamMember(brunoSimple)),
          );
          const fabiaAccessBrunoTeam = yield* runZQL(
            builder.team
              .where("id", "=", BRUNO_TEAM_ID)
              .whereExists("teamMembers", isTeamMember(fabiaSimple)),
          );

          expect(brunoAccessFabiaTeam).toHaveLength(0);
          expect(fabiaAccessBrunoTeam).toHaveLength(0);
        },
        Effect.provide(createAllDbsLayer({ seed: true })),
      ),
    );
  });

  describe("full context validation (strict auth)", () => {
    it.effect(
      "mismatched userId/memberId denies all access with full context",
      Effect.fn(
        function* () {
          const teamResult = yield* runZQL(
            builder.team
              .where("id", "=", FRENS_TEAM_ID)
              .whereExists("teamMembers", isTeamMemberFull(mismatchedCtx)),
          );
          const postResult = yield* runZQL(
            builder.teamMessageBoardPost
              .where("teamId", "=", FRENS_TEAM_ID)
              .whereExists("team", hasAccessFull(mismatchedCtx))
              .limit(1),
          );

          expect(teamResult).toHaveLength(0);
          expect(postResult).toHaveLength(0);
        },
        Effect.provide(createAllDbsLayer({ seed: true })),
      ),
      { timeout: 30_000 },
    );

    it.effect(
      "wrong orgId denies all access even to accessible teams",
      Effect.fn(
        function* () {
          const teamResult = yield* runZQL(
            builder.team
              .where("id", "=", FRENS_TEAM_ID)
              .whereExists("teamMembers", isTeamMemberFull(wrongOrgCtx)),
          );
          const memberResult = yield* runZQL(
            builder.teamMember
              .where("teamId", "=", FRENS_TEAM_ID)
              .whereExists("member", isMemberFull(wrongOrgCtx), { scalar: true }),
          );

          expect(teamResult).toHaveLength(0);
          expect(memberResult).toHaveLength(0);
        },
        Effect.provide(createAllDbsLayer({ seed: true })),
      ),
    );

    it.effect(
      "non-existent memberId denies all access",
      Effect.fn(
        function* () {
          const teamResult = yield* runZQL(
            builder.team
              .where("id", "=", FRENS_TEAM_ID)
              .whereExists("teamMembers", isTeamMemberFull(nonexistentCtx)),
          );
          const postResult = yield* runZQL(
            builder.teamMessageBoardPost
              .where("teamId", "=", FRENS_TEAM_ID)
              .whereExists("team", hasAccessFull(nonexistentCtx))
              .limit(1),
          );

          expect(teamResult).toHaveLength(0);
          expect(postResult).toHaveLength(0);
        },
        Effect.provide(createAllDbsLayer({ seed: true })),
      ),
    );
  });

  describe("user -> post access chain", () => {
    it.effect(
      "Bruno sees Frens posts via hasAccess (simple)",
      Effect.fn(
        function* () {
          const result = yield* runZQL(
            builder.teamMessageBoardPost
              .where("teamId", "=", FRENS_TEAM_ID)
              .whereExists("team", hasAccess(brunoSimple))
              .limit(10),
          );

          expect(result.length).toBeGreaterThan(0);
          for (const post of result) {
            expect(post.teamId).toBe(FRENS_TEAM_ID);
          }
        },
        Effect.provide(createAllDbsLayer({ seed: true })),
      ),
      { timeout: 30_000 },
    );

    it.effect(
      "Fabia sees ZERO Frens posts (complete denial)",
      Effect.fn(
        function* () {
          const result = yield* runZQL(
            builder.teamMessageBoardPost
              .where("teamId", "=", FRENS_TEAM_ID)
              .whereExists("team", hasAccess(fabiaSimple))
              .limit(10),
          );

          expect(result).toHaveLength(0);
        },
        Effect.provide(createAllDbsLayer({ seed: true })),
      ),
    );

    it.effect(
      "Bruno sees Bruno and Fabia posts",
      Effect.fn(
        function* () {
          const result = yield* runZQL(
            builder.teamMessageBoardPost
              .where("teamId", "=", BRUNO_AND_FABIA_TEAM_ID)
              .whereExists("team", hasAccess(brunoSimple))
              .limit(1),
          );

          expect(result).toHaveLength(1);
        },
        Effect.provide(createAllDbsLayer({ seed: true })),
      ),
    );

    it.effect(
      "Fabia sees Bruno and Fabia posts",
      Effect.fn(
        function* () {
          const result = yield* runZQL(
            builder.teamMessageBoardPost
              .where("teamId", "=", BRUNO_AND_FABIA_TEAM_ID)
              .whereExists("team", hasAccess(fabiaSimple))
              .limit(1),
          );

          expect(result).toHaveLength(1);
        },
        Effect.provide(createAllDbsLayer({ seed: true })),
      ),
    );
  });

  describe("user -> comment access chain", () => {
    it.effect(
      "Bruno sees comments on Bruno and Fabia team posts via inAccessiblePostFull",
      Effect.fn(
        function* () {
          const posts = yield* runZQL(
            builder.teamMessageBoardPost.where("teamId", "=", BRUNO_AND_FABIA_TEAM_ID).limit(1),
          );
          expect(posts.length).toBeGreaterThan(0);
          const postId = posts[0]!.id;

          const result = yield* runZQL(
            inAccessiblePostFull(brunoCtx)(
              builder.teamMessageBoardPostComment.where("postId", "=", postId),
            ).limit(5),
          );

          expect(result.length).toBeGreaterThan(0);
        },
        Effect.provide(createAllDbsLayer({ seed: true })),
      ),
      { timeout: 30_000 },
    );

    it.effect(
      "Both Bruno and Fabia see comments on shared team posts",
      Effect.fn(
        function* () {
          const posts = yield* runZQL(
            builder.teamMessageBoardPost.where("teamId", "=", BRUNO_AND_FABIA_TEAM_ID).limit(1),
          );
          expect(posts.length).toBeGreaterThan(0);
          const postId = posts[0]!.id;

          const brunoResult = yield* runZQL(
            inAccessiblePostFull(brunoCtx)(
              builder.teamMessageBoardPostComment.where("postId", "=", postId),
            ).limit(1),
          );
          const fabiaResult = yield* runZQL(
            inAccessiblePostFull(fabiaCtx)(
              builder.teamMessageBoardPostComment.where("postId", "=", postId),
            ).limit(1),
          );

          expect(brunoResult).toHaveLength(1);
          expect(fabiaResult).toHaveLength(1);
        },
        Effect.provide(createAllDbsLayer({ seed: true })),
      ),
    );
  });

  describe("role-based access", () => {
    it.effect(
      "owner (Bruno) passes isAdminOrOwner",
      Effect.fn(
        function* () {
          const result = yield* runZQL(
            builder.organization
              .where("id", "=", REINTERSECT_ORG_ID)
              .whereExists("members", isAdminOrOwner(brunoCtx), { scalar: true }),
          );

          expect(result).toHaveLength(1);
        },
        Effect.provide(createAllDbsLayer({ seed: true })),
      ),
      { timeout: 30_000 },
    );

    it.effect(
      "admin (Austin) passes isAdminOrOwner",
      Effect.fn(
        function* () {
          const result = yield* runZQL(
            builder.organization
              .where("id", "=", REINTERSECT_ORG_ID)
              .whereExists("members", isAdminOrOwner(austinCtx), { scalar: true }),
          );

          expect(result).toHaveLength(1);
        },
        Effect.provide(createAllDbsLayer({ seed: true })),
      ),
    );

    it.effect(
      "member (Fabia) fails isAdminOrOwner",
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

  describe("cross-organization isolation", () => {
    it.effect(
      "user with wrong orgId cannot see any teams via full context",
      Effect.fn(
        function* () {
          const allTeams = yield* runZQL(
            builder.team.whereExists("teamMembers", isTeamMemberFull(wrongOrgCtx)),
          );

          expect(allTeams).toHaveLength(0);
        },
        Effect.provide(createAllDbsLayer({ seed: true })),
      ),
      { timeout: 30_000 },
    );

    it.effect(
      "user with wrong orgId cannot see any posts via full context",
      Effect.fn(
        function* () {
          const allPosts = yield* runZQL(
            builder.teamMessageBoardPost.whereExists("team", hasAccessFull(wrongOrgCtx)).limit(10),
          );

          expect(allPosts).toHaveLength(0);
        },
        Effect.provide(createAllDbsLayer({ seed: true })),
      ),
    );

    it.effect(
      "user with wrong orgId cannot see any members via full context",
      Effect.fn(
        function* () {
          const userResult = yield* runZQL(
            builder.user
              .where("id", "=", BRUNO_USER_ID)
              .whereExists("members", (q) =>
                q
                  .where("organizationId", "=", wrongOrgCtx.orgId)
                  .whereExists("user", isUser(wrongOrgCtx), { scalar: true }),
              ),
          );

          expect(userResult).toHaveLength(0);
        },
        Effect.provide(createAllDbsLayer({ seed: true })),
      ),
    );
  });

  describe("full auth chain verification", () => {
    it.effect(
      "complete chain: user -> member -> teamMember -> team -> post (full context)",
      Effect.fn(
        function* () {
          const userCheck = yield* runZQL(
            builder.user
              .where("id", "=", BRUNO_USER_ID)
              .whereExists("members", isMemberFull(brunoCtx)),
          );
          expect(userCheck).toHaveLength(1);

          const memberCheck = yield* runZQL(
            builder.member
              .where("id", "=", BRUNO_MEMBER_ID)
              .whereExists("user", isUser(brunoCtx), { scalar: true }),
          );
          expect(memberCheck).toHaveLength(1);

          const teamMemberCheck = yield* runZQL(
            builder.teamMember
              .where("teamId", "=", FRENS_TEAM_ID)
              .whereExists("member", isMemberFull(brunoCtx), { scalar: true }),
          );
          expect(teamMemberCheck).toHaveLength(1);

          const teamCheck = yield* runZQL(
            builder.team
              .where("id", "=", FRENS_TEAM_ID)
              .whereExists("teamMembers", isTeamMemberFull(brunoCtx)),
          );
          expect(teamCheck).toHaveLength(1);

          const postCheck = yield* runZQL(
            builder.teamMessageBoardPost
              .where("teamId", "=", FRENS_TEAM_ID)
              .whereExists("team", hasAccessFull(brunoCtx))
              .limit(1),
          );
          expect(postCheck).toHaveLength(1);
        },
        Effect.provide(createAllDbsLayer({ seed: true })),
      ),
      { timeout: 30_000 },
    );

    it.effect(
      "breaking any link in the full context chain denies access",
      Effect.fn(
        function* () {
          const wrongUserIdCtx = { ...brunoCtx, userId: "wrong-user-id" };
          const wrongMemberIdCtx = { ...brunoCtx, memberId: "wrong-member-id" };
          const wrongOrgIdCtx = { ...brunoCtx, orgId: "wrong-org-id" };

          const wrongUserResult = yield* runZQL(
            builder.team
              .where("id", "=", FRENS_TEAM_ID)
              .whereExists("teamMembers", isTeamMemberFull(wrongUserIdCtx)),
          );
          const wrongMemberResult = yield* runZQL(
            builder.team
              .where("id", "=", FRENS_TEAM_ID)
              .whereExists("teamMembers", isTeamMemberFull(wrongMemberIdCtx)),
          );
          const wrongOrgResult = yield* runZQL(
            builder.team
              .where("id", "=", FRENS_TEAM_ID)
              .whereExists("teamMembers", isTeamMemberFull(wrongOrgIdCtx)),
          );

          expect(wrongUserResult).toHaveLength(0);
          expect(wrongMemberResult).toHaveLength(0);
          expect(wrongOrgResult).toHaveLength(0);
        },
        Effect.provide(createAllDbsLayer({ seed: true })),
      ),
    );
  });
});

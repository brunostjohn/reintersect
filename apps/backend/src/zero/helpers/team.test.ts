// @ts-expect-error: vitest exists at runtime
import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_AND_FABIA_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  FRENS_TEAM_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL } from "@/__test__";
import { builder } from "@/zero/builder";
import { bySlug, hasAccess, hasAccessFull, isMember, isTeamMember } from "@/zero/helpers";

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
        expect(result[0]?.name).toBe("Frens");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "should not return team when member lacks access",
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
    "should return Bruno Only team for Bruno",
    Effect.fn(
      function* () {
        const result = yield* runZQL(
          builder.team
            .where("id", "=", BRUNO_TEAM_ID)
            .whereExists("teamMembers", isTeamMember(brunoCtx)),
        );

        expect(result).toHaveLength(1);
        expect(result[0]?.name).toBe("Bruno Only");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("hasAccess", () => {
  const brunoCtx = { memberId: BRUNO_MEMBER_ID };
  const fabiaCtx = { memberId: FABIA_MEMBER_ID };

  it.effect(
    "should return post when member has team access",
    Effect.fn(
      function* () {
        const result = yield* runZQL(
          builder.teamMessageBoardPost
            .where("teamId", "=", FRENS_TEAM_ID)
            .whereExists("team", hasAccess(brunoCtx))
            .limit(1),
        );

        expect(result).toHaveLength(1);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should not return post when member lacks team access",
    Effect.fn(
      function* () {
        const result = yield* runZQL(
          builder.teamMessageBoardPost
            .where("teamId", "=", FRENS_TEAM_ID)
            .whereExists("team", hasAccess(fabiaCtx))
            .limit(1),
        );

        expect(result).toHaveLength(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should return post from Bruno and Fabia team for both members",
    Effect.fn(
      function* () {
        const brunoResult = yield* runZQL(
          builder.teamMessageBoardPost
            .where("teamId", "=", BRUNO_AND_FABIA_TEAM_ID)
            .whereExists("team", hasAccess(brunoCtx))
            .limit(1),
        );
        const fabiaResult = yield* runZQL(
          builder.teamMessageBoardPost
            .where("teamId", "=", BRUNO_AND_FABIA_TEAM_ID)
            .whereExists("team", hasAccess(fabiaCtx))
            .limit(1),
        );

        expect(brunoResult).toHaveLength(1);
        expect(fabiaResult).toHaveLength(1);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("hasAccessFull", () => {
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

  it.effect(
    "should validate full auth chain for team access",
    Effect.fn(
      function* () {
        const result = yield* runZQL(
          builder.teamMessageBoardPost
            .where("teamId", "=", FRENS_TEAM_ID)
            .whereExists("team", hasAccessFull(brunoCtx))
            .limit(1),
        );

        expect(result).toHaveLength(1);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail auth chain when user/member mismatch",
    Effect.fn(
      function* () {
        const result = yield* runZQL(
          builder.teamMessageBoardPost
            .where("teamId", "=", FRENS_TEAM_ID)
            .whereExists("team", hasAccessFull(wrongUserCtx))
            .limit(1),
        );

        expect(result).toHaveLength(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail when member not in team",
    Effect.fn(
      function* () {
        const result = yield* runZQL(
          builder.teamMessageBoardPost
            .where("teamId", "=", FRENS_TEAM_ID)
            .whereExists("team", hasAccessFull(fabiaCtx))
            .limit(1),
        );

        expect(result).toHaveLength(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("bySlug", () => {
  const ctx = { orgId: REINTERSECT_ORG_ID };
  const wrongOrgCtx = { orgId: "wrong-org-id" };

  it.effect(
    "should find post by team slug within organization",
    Effect.fn(
      function* () {
        const result = yield* runZQL(
          builder.teamMessageBoardPost
            .whereExists("team", bySlug(ctx, "frens"), { scalar: true })
            .limit(1),
        );

        expect(result).toHaveLength(1);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should not find post with wrong organization",
    Effect.fn(
      function* () {
        const result = yield* runZQL(
          builder.teamMessageBoardPost
            .whereExists("team", bySlug(wrongOrgCtx, "frens"), { scalar: true })
            .limit(1),
        );

        expect(result).toHaveLength(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should not find post with nonexistent slug",
    Effect.fn(
      function* () {
        const result = yield* runZQL(
          builder.teamMessageBoardPost
            .whereExists("team", bySlug(ctx, "nonexistent-slug"), { scalar: true })
            .limit(1),
        );

        expect(result).toHaveLength(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("composing helpers", () => {
  const brunoCtx = {
    memberId: BRUNO_MEMBER_ID,
    userId: BRUNO_USER_ID,
    orgId: REINTERSECT_ORG_ID,
  };

  it.effect(
    "should compose bySlug with isTeamMember for scoped access",
    Effect.fn(
      function* () {
        const result = yield* runZQL(
          builder.teamMessageBoardPost
            .whereExists(
              "team",
              (q) =>
                bySlug(brunoCtx, "frens")(q).whereExists("teamMembers", isTeamMember(brunoCtx)),
              { scalar: true },
            )
            .limit(1),
        );

        expect(result).toHaveLength(1);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail composed query when member lacks access",
    Effect.fn(
      function* () {
        const fabiaCtx = {
          memberId: FABIA_MEMBER_ID,
          userId: FABIA_USER_ID,
          orgId: REINTERSECT_ORG_ID,
        };

        const result = yield* runZQL(
          builder.teamMessageBoardPost
            .whereExists(
              "team",
              (q) =>
                bySlug(fabiaCtx, "frens")(q).whereExists("teamMembers", isTeamMember(fabiaCtx)),
              { scalar: true },
            )
            .limit(1),
        );

        expect(result).toHaveLength(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should use isMember in nested whereExists for auth",
    Effect.fn(
      function* () {
        const result = yield* runZQL(
          builder.team
            .where("id", "=", BRUNO_AND_FABIA_TEAM_ID)
            .whereExists("teamMembers", (q) =>
              q
                .where("memberId", "=", brunoCtx.memberId)
                .whereExists("member", isMember(brunoCtx), { scalar: true }),
            ),
        );

        expect(result).toHaveLength(1);
        expect(result[0]?.name).toBe("Bruno and Fabia");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

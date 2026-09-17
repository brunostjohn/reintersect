import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_MEMORY_PROFILE_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_MEMORY_PROFILE_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  REINTERSECT_WORKSPACE_MEMORY_PROFILE_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL } from "#__test__/index";
import { memoryQueries } from "#queries/memories";

const BRUNO_CTX = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const AUSTIN_CTX = {
  memberId: AUSTIN_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: AUSTIN_USER_ID,
};

const FABIA_CTX = {
  memberId: FABIA_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: FABIA_USER_ID,
};

const profile = (
  ctx: typeof BRUNO_CTX,
  args: { readonly scopeKind: "member" | "circle" | "workspace"; readonly teamId?: string },
) => runZQL(memoryQueries.profile.fn({ args, ctx }));

describe("memories.profile", () => {
  it.effect(
    "serves the caller's own member profile and nobody else's",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const owner = yield* profile(BRUNO_CTX, { scopeKind: "member" });
        const other = yield* profile(AUSTIN_CTX, { scopeKind: "member" });

        expect(owner?.id).toBe(BRUNO_MEMORY_PROFILE_ID);
        expect(owner?.summary).toContain("Bruno");
        expect(typeof owner?.summarizedAt).toBe("number");
        expect(other).toBeUndefined();

        yield* db.member.update({ where: { id: BRUNO_MEMBER_ID }, data: { deactivated: true } });

        expect(yield* profile(BRUNO_CTX, { scopeKind: "member" })).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "serves a circle profile to every circle member and stops when the membership is disabled",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const forCircle = (ctx: typeof BRUNO_CTX) =>
          profile(ctx, { scopeKind: "circle", teamId: ALL_HANDS_TEAM_ID });

        expect((yield* forCircle(FABIA_CTX))?.id).toBe(ALL_HANDS_MEMORY_PROFILE_ID);
        expect(yield* profile(FABIA_CTX, { scopeKind: "circle" })).toBeUndefined();

        yield* db.teamMember.updateMany({
          where: { teamId: ALL_HANDS_TEAM_ID, memberId: FABIA_MEMBER_ID },
          data: { disabled: true },
        });

        expect(yield* forCircle(FABIA_CTX)).toBeUndefined();
        expect((yield* forCircle(BRUNO_CTX))?.id).toBe(ALL_HANDS_MEMORY_PROFILE_ID);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "serves the workspace profile to every active member",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const forWorkspace = (ctx: typeof BRUNO_CTX) => profile(ctx, { scopeKind: "workspace" });

        expect((yield* forWorkspace(BRUNO_CTX))?.id).toBe(REINTERSECT_WORKSPACE_MEMORY_PROFILE_ID);
        expect((yield* forWorkspace(FABIA_CTX))?.id).toBe(REINTERSECT_WORKSPACE_MEMORY_PROFILE_ID);

        yield* db.member.update({ where: { id: FABIA_MEMBER_ID }, data: { deactivated: true } });

        expect(yield* forWorkspace(FABIA_CTX)).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "still returns a profile row whose summary is empty",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.agentMemoryScopeProfile.update({
          where: { id: BRUNO_MEMORY_PROFILE_ID },
          data: { summary: "", summarizedAt: null },
        });

        const owner = yield* profile(BRUNO_CTX, { scopeKind: "member" });

        expect(owner?.id).toBe(BRUNO_MEMORY_PROFILE_ID);
        expect(owner?.summary).toBe("");
        expect(owner?.summarizedAt ?? null).toBeNull();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

const MINUTE_MS = 60_000;

const codingSessions = (ctx: typeof BRUNO_CTX) =>
  runZQL(memoryQueries.codingSessions.fn({ args: {}, ctx }));

describe("memories.codingSessions", () => {
  it.effect(
    "serves the caller's own workspace sessions newest first and stops for a deactivated member",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.agentCodingSession.createMany({
          data: [
            {
              organizationId: REINTERSECT_ORG_ID,
              memberId: BRUNO_MEMBER_ID,
              host: "claudeCode",
              hostSessionId: "mine-old",
              lastEventAt: new Date(Date.now() - 30 * MINUTE_MS),
            },
            {
              organizationId: REINTERSECT_ORG_ID,
              memberId: BRUNO_MEMBER_ID,
              host: "claudeCode",
              hostSessionId: "mine-new",
              lastEventAt: new Date(Date.now() - MINUTE_MS),
            },
            {
              organizationId: REINTERSECT_ORG_ID,
              memberId: AUSTIN_MEMBER_ID,
              host: "claudeCode",
              hostSessionId: "other-member",
              lastEventAt: new Date(Date.now() - 2 * MINUTE_MS),
            },
            {
              organizationId: SANDBOX_ORG_ID,
              memberId: BRUNO_MEMBER_ID,
              host: "claudeCode",
              hostSessionId: "other-workspace",
              lastEventAt: new Date(Date.now() - 2 * MINUTE_MS),
            },
          ],
        });

        expect(
          (yield* codingSessions(BRUNO_CTX)).map(({ hostSessionId }) => hostSessionId),
        ).toEqual(["mine-new", "mine-old"]);
        expect(
          (yield* codingSessions(AUSTIN_CTX)).map(({ hostSessionId }) => hostSessionId),
        ).toEqual(["other-member"]);

        yield* db.member.update({ where: { id: BRUNO_MEMBER_ID }, data: { deactivated: true } });

        expect(yield* codingSessions(BRUNO_CTX)).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

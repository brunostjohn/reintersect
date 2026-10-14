import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect, Predicate } from "effect";
import { createAllDbsLayer, runZQL } from "#__test__/index";
import { orgQueries } from "#queries/orgs";

const fabia = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

const disableInAllHands = (memberId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.teamMember.update({
      where: { teamId_memberId: { teamId: ALL_HANDS_TEAM_ID, memberId } },
      data: { disabled: true },
    });
  });

const memberIds = (rows: ReadonlyArray<{ readonly id: string }>) => rows.map(({ id }) => id);

describe("orgs.circleInviteSearch", () => {
  it.effect(
    "marks each matching workspace member with their active membership of the circle",
    () =>
      Effect.gen(function* () {
        yield* disableInAllHands(AUSTIN_MEMBER_ID);

        const rows = yield* runZQL(
          orgQueries.circleInviteSearch.fn({
            args: { circleSlug: "all-hands", limit: 50 },
            ctx: fabia,
          }),
        );
        const bruno = rows.find(({ id }) => id === BRUNO_MEMBER_ID);
        const austin = rows.find(({ id }) => id === AUSTIN_MEMBER_ID);

        expect(bruno?.teamMember?.teamId).toBe(ALL_HANDS_TEAM_ID);
        expect(bruno?.user).toBeDefined();
        expect(austin).toBeDefined();
        expect(austin?.teamMember ?? null).toBeNull();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "searches and limits on the server",
    () =>
      Effect.gen(function* () {
        const searched = yield* runZQL(
          orgQueries.circleInviteSearch.fn({
            args: { circleSlug: "all-hands", search: "austin", limit: 50 },
            ctx: fabia,
          }),
        );
        const limited = yield* runZQL(
          orgQueries.circleInviteSearch.fn({
            args: { circleSlug: "all-hands", limit: 1 },
            ctx: fabia,
          }),
        );

        expect(memberIds(searched)).toEqual([AUSTIN_MEMBER_ID]);
        expect(limited).toHaveLength(1);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "reveals no memberships of a circle the caller is not in",
    () =>
      Effect.gen(function* () {
        yield* disableInAllHands(FABIA_MEMBER_ID);

        const rows = yield* runZQL(
          orgQueries.circleInviteSearch.fn({
            args: { circleSlug: "all-hands", limit: 50 },
            ctx: fabia,
          }),
        );

        expect(rows.length).toBeGreaterThan(0);
        expect(rows.filter(({ teamMember }) => Predicate.isNotNullable(teamMember))).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("orgs.orgMembers inCircleSlug", () => {
  it.effect(
    "keeps only active members of the circle",
    () =>
      Effect.gen(function* () {
        yield* disableInAllHands(AUSTIN_MEMBER_ID);

        const rows = yield* runZQL(
          orgQueries.orgMembers.fn({ args: { inCircleSlug: "all-hands", limit: 50 }, ctx: fabia }),
        );

        expect(memberIds(rows)).toContain(BRUNO_MEMBER_ID);
        expect(memberIds(rows)).toContain(FABIA_MEMBER_ID);
        expect(memberIds(rows)).not.toContain(AUSTIN_MEMBER_ID);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "returns nobody for a circle the caller is not in",
    () =>
      Effect.gen(function* () {
        yield* disableInAllHands(FABIA_MEMBER_ID);

        const rows = yield* runZQL(
          orgQueries.orgMembers.fn({ args: { inCircleSlug: "all-hands", limit: 50 }, ctx: fabia }),
        );

        expect(rows).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  FABIA_MEMBER_ID,
  FABIA_TEAM_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { ensureTeamHeadMany } from "@reintersect/database/turnState";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect } from "effect";
import { CIRCLE_AUDIENCE_LIMIT, loadCircleAudience } from "./circleAudience";

const audienceOf = (circleId: string) =>
  loadCircleAudience({ circleId, orgId: REINTERSECT_ORG_ID });

interface MembershipOptions {
  readonly memberId: string;
  readonly teamId: string;
}

const disableMembership = ({ memberId, teamId }: MembershipOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamMember.update({
      where: { teamId_memberId: { teamId, memberId } },
      data: { disabled: true },
    }),
  );

const deactivateMember = (memberId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.member.update({ where: { id: memberId }, data: { deactivated: true } }),
  );

describe("loadCircleAudience", () => {
  it.effect(
    "includes every circle whose members cover the given circle's members",
    () =>
      Effect.gen(function* () {
        const frens = yield* audienceOf(FRENS_TEAM_ID);
        const brunoOnly = yield* audienceOf(BRUNO_TEAM_ID);

        expect(frens[0]).toBe(FRENS_TEAM_ID);
        expect([...frens].sort()).toEqual([ALL_HANDS_TEAM_ID, FRENS_TEAM_ID].sort());
        expect(brunoOnly[0]).toBe(BRUNO_TEAM_ID);
        expect([...brunoOnly].sort()).toEqual(
          [ALL_HANDS_TEAM_ID, BRUNO_TEAM_ID, FRENS_TEAM_ID].sort(),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves out a circle missing even one of the given circle's members",
    () =>
      Effect.gen(function* () {
        expect(yield* audienceOf(ALL_HANDS_TEAM_ID)).toEqual([ALL_HANDS_TEAM_ID]);

        const fabiaOnly = yield* audienceOf(FABIA_TEAM_ID);

        expect(fabiaOnly).toContain(ALL_HANDS_TEAM_ID);
        expect(fabiaOnly).not.toContain(FRENS_TEAM_ID);
        expect(fabiaOnly).not.toContain(BRUNO_TEAM_ID);
        expect(fabiaOnly).not.toContain(AUSTIN_TEAM_ID);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "ignores a disabled membership in the given circle",
    () =>
      Effect.gen(function* () {
        expect(yield* audienceOf(FRENS_TEAM_ID)).not.toContain(BRUNO_TEAM_ID);

        yield* disableMembership({ memberId: AUSTIN_MEMBER_ID, teamId: FRENS_TEAM_ID });

        expect(yield* audienceOf(FRENS_TEAM_ID)).toContain(BRUNO_TEAM_ID);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "does not count a disabled membership in the other circle",
    () =>
      Effect.gen(function* () {
        expect(yield* audienceOf(FRENS_TEAM_ID)).toContain(ALL_HANDS_TEAM_ID);

        yield* disableMembership({ memberId: BRUNO_MEMBER_ID, teamId: ALL_HANDS_TEAM_ID });

        expect(yield* audienceOf(FRENS_TEAM_ID)).toEqual([FRENS_TEAM_ID]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "ignores a deactivated member on both sides",
    () =>
      Effect.gen(function* () {
        expect(yield* audienceOf(ALL_HANDS_TEAM_ID)).toEqual([ALL_HANDS_TEAM_ID]);

        yield* deactivateMember(FABIA_MEMBER_ID);

        const allHands = yield* audienceOf(ALL_HANDS_TEAM_ID);

        expect(allHands).toContain(FRENS_TEAM_ID);
        expect(allHands).not.toContain(FABIA_TEAM_ID);
        expect(yield* audienceOf(FABIA_TEAM_ID)).toEqual([FABIA_TEAM_ID]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "is only the given circle when it has no active members or sits in another workspace",
    () =>
      Effect.gen(function* () {
        yield* deactivateMember(AUSTIN_MEMBER_ID);

        expect(yield* audienceOf(AUSTIN_TEAM_ID)).toEqual([AUSTIN_TEAM_ID]);
        expect(
          yield* loadCircleAudience({ circleId: FRENS_TEAM_ID, orgId: "another-workspace" }),
        ).toEqual([FRENS_TEAM_ID]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "caps the set and always keeps the given circle",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const extraIds = Array.makeBy(
          CIRCLE_AUDIENCE_LIMIT + 20,
          (index) => `audience-cap-${index}`,
        );
        yield* db.team.createMany({
          data: Array.map(extraIds, (id) => ({
            emoji: "🧪",
            id,
            name: id,
            orgId: REINTERSECT_ORG_ID,
            slug: id,
          })),
        });
        yield* ensureTeamHeadMany(extraIds);
        yield* db.teamMember.createMany({
          data: Array.map(extraIds, (teamId) => ({
            memberId: BRUNO_MEMBER_ID,
            role: "member" as const,
            teamId,
          })),
        });

        const audience = yield* audienceOf(BRUNO_TEAM_ID);

        expect(audience).toHaveLength(CIRCLE_AUDIENCE_LIMIT);
        expect(audience[0]).toBe(BRUNO_TEAM_ID);
        expect(Array.dedupe(audience)).toHaveLength(CIRCLE_AUDIENCE_LIMIT);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});

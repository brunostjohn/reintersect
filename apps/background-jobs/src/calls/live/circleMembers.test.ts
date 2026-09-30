import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  FABIA_MEMBER_ID,
} from "@reintersect/zero/test";
import { Effect } from "effect";
import { loadCircleMembers } from "./circleMembers";

describe("loadCircleMembers", () => {
  it.effect("lists everyone active in the workspace and marks who is in the circle", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* db.teamMember.updateMany({
        where: { teamId: ALL_HANDS_TEAM_ID, memberId: AUSTIN_MEMBER_ID },
        data: { disabled: true },
      });
      yield* db.member.update({ where: { id: FABIA_MEMBER_ID }, data: { deactivated: true } });

      const roster = yield* loadCircleMembers(ALL_HANDS_TEAM_ID);
      const austin = roster.find(({ memberId }) => memberId === AUSTIN_MEMBER_ID);
      const bruno = roster.find(({ memberId }) => memberId === BRUNO_MEMBER_ID);

      expect(austin).toStrictEqual({
        memberId: AUSTIN_MEMBER_ID,
        firstName: "Austin",
        lastName: "Powers",
        name: "Austin Powers",
        inCircle: false,
      });
      expect(bruno?.inCircle).toBe(true);
      expect(roster.some(({ memberId }) => memberId === FABIA_MEMBER_ID)).toBe(false);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("lists no one for a circle that does not exist", () =>
    Effect.gen(function* () {
      expect(yield* loadCircleMembers("team_missing")).toStrictEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

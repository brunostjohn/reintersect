import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect } from "effect";
import { loadCircleAgentRoster } from "./roster";

const TEST_TIMEOUT = { timeout: 60_000 };

describe("loadCircleAgentRoster", () => {
  it.effect(
    "lists active circle members with the asker and thread people first",
    () =>
      Effect.gen(function* () {
        const roster = yield* loadCircleAgentRoster({
          circleId: ALL_HANDS_TEAM_ID,
          priorityMemberIds: [FABIA_MEMBER_ID, AUSTIN_MEMBER_ID],
        });
        const ids = Array.map(roster.members, ({ memberId }) => memberId);

        expect(ids.slice(0, 2)).toEqual([FABIA_MEMBER_ID, AUSTIN_MEMBER_ID]);
        expect(ids).toContain(BRUNO_MEMBER_ID);
        expect(Array.dedupe(ids)).toEqual(ids);
        expect(roster.members[0]?.name).toContain("Fabia");
        expect(roster.overflow).toBe(0);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "leaves out members who left the circle or were deactivated",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.teamMember.update({
          where: { teamId_memberId: { teamId: ALL_HANDS_TEAM_ID, memberId: FABIA_MEMBER_ID } },
          data: { disabled: true },
        });
        yield* db.member.update({ where: { id: AUSTIN_MEMBER_ID }, data: { deactivated: true } });

        const roster = yield* loadCircleAgentRoster({
          circleId: ALL_HANDS_TEAM_ID,
          priorityMemberIds: [FABIA_MEMBER_ID],
        });

        expect(Array.map(roster.members, ({ memberId }) => memberId)).toEqual([BRUNO_MEMBER_ID]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );
});

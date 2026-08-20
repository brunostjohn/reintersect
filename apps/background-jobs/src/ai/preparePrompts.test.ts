import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FRENS_TEAM_ID,
  PrismaService,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect } from "effect";
import { preparePromptsAndUserData } from "./preparePrompts";

const circlesAndIds = preparePromptsAndUserData({ memberId: BRUNO_MEMBER_ID }).pipe(
  Effect.map(({ userData }) => userData.circlesAndIds),
);

const disableTeamMember = (teamId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamMember.update({
      where: { teamId_memberId: { teamId, memberId: BRUNO_MEMBER_ID } },
      data: { disabled: true },
    }),
  );

describe("preparePromptsAndUserData", () => {
  it.effect(
    "drops a circle from the prompt once the member is removed from it",
    () =>
      Effect.gen(function* () {
        expect(yield* circlesAndIds).toContain(FRENS_TEAM_ID);

        yield* disableTeamMember(FRENS_TEAM_ID);

        const remaining = yield* circlesAndIds;

        expect(remaining).not.toContain(FRENS_TEAM_ID);
        expect(remaining).not.toContain("Frens");
        expect(remaining).toContain(ALL_HANDS_TEAM_ID);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "refuses to compile a prompt for a member removed from the workspace",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.member.update({
          where: { id: BRUNO_MEMBER_ID },
          data: { deactivated: true },
        });

        expect((yield* Effect.flip(circlesAndIds))._tag).toBe("NoSuchElementException");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});

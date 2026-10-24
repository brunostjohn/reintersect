import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_TEAM_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect } from "effect";
import { seedConnectedCircle } from "#testFixtures/connectedCircles";
import { audienceAllPublic } from "./audience";

const TEST_TIMEOUT = { timeout: 60_000 };

const allPublic = (circleIds: ReadonlyArray<string>) =>
  audienceAllPublic({ organizationId: REINTERSECT_ORG_ID, circleIds });

const publishCircles = Effect.flatMap(PrismaService, (db) =>
  db.team.updateMany({
    where: { id: { in: [ALL_HANDS_TEAM_ID, FRENS_TEAM_ID, AUSTIN_TEAM_ID] } },
    data: { visibility: "public", external: false },
  }),
);

describe("audienceAllPublic", () => {
  it.effect(
    "holds only while every circle in the audience is public, internal and unconnected",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* publishCircles;

        expect(yield* allPublic([FRENS_TEAM_ID, ALL_HANDS_TEAM_ID])).toBe(true);

        yield* db.team.update({
          where: { id: ALL_HANDS_TEAM_ID },
          data: { visibility: "private" },
        });

        expect(yield* allPublic([FRENS_TEAM_ID, ALL_HANDS_TEAM_ID])).toBe(false);
        expect(yield* allPublic([FRENS_TEAM_ID])).toBe(true);

        yield* db.team.update({ where: { id: AUSTIN_TEAM_ID }, data: { external: true } });

        expect(yield* allPublic([FRENS_TEAM_ID, AUSTIN_TEAM_ID])).toBe(false);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "fails closed for a connected circle, a circle it can't find and an empty audience",
    () =>
      Effect.gen(function* () {
        yield* publishCircles;
        yield* seedConnectedCircle(AUSTIN_TEAM_ID);

        expect(yield* allPublic([FRENS_TEAM_ID, AUSTIN_TEAM_ID])).toBe(false);
        expect(yield* allPublic([FRENS_TEAM_ID, "circle-that-is-gone"])).toBe(false);
        expect(yield* allPublic([])).toBe(false);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );
});

import { describe, expect, it } from "@effect/vitest";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { circleAgentReader } from "@reintersect/database/circleAgent";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_TEAM_ID,
  FABIA_TEAM_ID,
  FRENS_TEAM_ID,
} from "@reintersect/database/seedIds";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect } from "effect";
import { seedConnectedCircle } from "#testFixtures/connectedCircles";
import { readerAudienceCircleIds } from "./unpromptedContext";

const TEST_TIMEOUT = { timeout: 60_000 };

const openCircles = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.team.updateMany({
    where: { id: { in: [ALL_HANDS_TEAM_ID, FRENS_TEAM_ID] } },
    data: { visibility: "public", external: false, kind: "chat" },
  });
  yield* db.team.updateMany({
    where: { id: { in: [BRUNO_TEAM_ID, FABIA_TEAM_ID] } },
    data: { visibility: "private" },
  });
});

describe("readerAudienceCircleIds", () => {
  it.effect(
    "reads public circles only, with no private circle unless it is the grant",
    () =>
      Effect.gen(function* () {
        yield* openCircles;

        const reader = circleAgentReader({ orgId: REINTERSECT_ORG_ID });
        const ids = yield* readerAudienceCircleIds({ reader, pinned: [ALL_HANDS_TEAM_ID] });

        expect(ids[0]).toBe(ALL_HANDS_TEAM_ID);
        expect(ids).toContain(FRENS_TEAM_ID);
        expect(Array.intersection(ids, [BRUNO_TEAM_ID, FABIA_TEAM_ID])).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "adds the granted private circle first and still no other private circle",
    () =>
      Effect.gen(function* () {
        yield* openCircles;

        const reader = circleAgentReader({
          orgId: REINTERSECT_ORG_ID,
          grantCircleId: BRUNO_TEAM_ID,
        });
        const ids = yield* readerAudienceCircleIds({ reader, pinned: [BRUNO_TEAM_ID] });

        expect(ids[0]).toBe(BRUNO_TEAM_ID);
        expect(ids).toContain(ALL_HANDS_TEAM_ID);
        expect(ids).not.toContain(FABIA_TEAM_ID);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "never pins a private circle the reader was not granted, or a connected circle",
    () =>
      Effect.gen(function* () {
        yield* openCircles;
        yield* seedConnectedCircle(FRENS_TEAM_ID);

        const reader = circleAgentReader({ orgId: REINTERSECT_ORG_ID });
        const ids = yield* readerAudienceCircleIds({
          reader,
          pinned: [FABIA_TEAM_ID, FRENS_TEAM_ID, ALL_HANDS_TEAM_ID],
        });

        expect(ids[0]).toBe(ALL_HANDS_TEAM_ID);
        expect(ids).not.toContain(FABIA_TEAM_ID);
        expect(ids).not.toContain(FRENS_TEAM_ID);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );
});

import { describe, expect, it } from "@effect/vitest";
import { FABIA_MEMBER_ID, REINTERSECT_ORG_ID } from "@reintersect/database";
import { MeilisearchTest } from "@reintersect/effect/test";
import { Effect, Option, pipe, Struct, TestClock } from "effect";
import { circleScope } from "#circleChat/testFixtures";
import { callHit, detectTestLayer, seedCircle } from "./detectFixtures.ts";
import { searchSignals } from "./signalSearch.ts";
import { PROACTIVE_NOW } from "./testFixtures.ts";

describe("searchSignals", () => {
  it.effect(
    "keeps a call turn indexed before speakerProbable existed, as a named voice",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        yield* TestClock.setTime(PROACTIVE_NOW);

        const teamId = yield* seedCircle({ visibility: "public" });
        const older = pipe(
          callHit({ circleId: teamId, speakerMemberId: FABIA_MEMBER_ID, score: 0.9 }),
          Struct.omit("speakerProbable"),
        );

        yield* meilisearch.setSearchResponses([[], [], [older]]);

        const evidence = yield* searchSignals({
          scope: circleScope({ teamId, organizationId: REINTERSECT_ORG_ID }),
          postId: "call-recall-elsewhere",
          audienceCircleIds: [teamId],
          query: "export job queue",
          nowMs: PROACTIVE_NOW,
        });

        expect(older).not.toHaveProperty("speakerProbable");
        expect(evidence.calls).toMatchObject([
          {
            callId: "call-recall",
            speakerProbable: false,
            speakerMemberId: Option.some(FABIA_MEMBER_ID),
          },
        ]);
      }).pipe(Effect.provide(detectTestLayer({}))),
    { timeout: 60_000 },
  );
});

import { describe, expect, it } from "@effect/vitest";
import { ALL_HANDS_TEAM_ID, BRUNO_MEMBER_ID, FABIA_MEMBER_ID } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect } from "effect";
import { addedToCircleSignals } from "./circleKinds";

describe("circle signal builders", () => {
  it.effect(
    "tells the added member about the circle, keyed by when they joined",
    () =>
      Effect.gen(function* () {
        const signals = yield* addedToCircleSignals({
          payload: { teamId: ALL_HANDS_TEAM_ID, memberId: BRUNO_MEMBER_ID },
          context: { actorId: FABIA_MEMBER_ID },
          memberIds: [BRUNO_MEMBER_ID],
        });

        expect(signals).toMatchObject([
          {
            kind: "added-to-circle",
            subject: { kind: "circle", id: ALL_HANDS_TEAM_ID },
            actorId: FABIA_MEMBER_ID,
            context: { circleId: ALL_HANDS_TEAM_ID },
            audience: [
              { memberId: BRUNO_MEMBER_ID, reason: "addedToCircle", tier: "worthKnowing" },
            ],
          },
        ]);
        expect(signals[0]?.occurrenceKey).toMatch(
          new RegExp(`^circleMember:${ALL_HANDS_TEAM_ID}:${BRUNO_MEMBER_ID}:\\d+$`),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});

import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, REINTERSECT_ORG_ID, testPostId } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Option } from "effect";
import { circleAgentSourceKey, claimTurn, listActions, readTurnState } from "./turnState";
import { MAX_CIRCLE_WRITES, makeCircleAgentWriteLedger } from "./writeLedger";

const TEST_TIMEOUT = { timeout: 30_000 };

const testLayer = createAllDbsLayer({ seed: true });

const claim = claimTurn({
  sourceKey: circleAgentSourceKey({ kind: "reply", replyId: "reply-ledger" }),
  organizationId: REINTERSECT_ORG_ID,
  postId: testPostId(0),
  sourceReplyId: "reply-ledger",
  threadRootId: null,
  triggeredByMemberId: BRUNO_MEMBER_ID,
  trigger: "explicit",
});

describe("makeCircleAgentWriteLedger", () => {
  it.effect(
    "admits one pin and one check back per turn and marks the turn acting",
    () =>
      Effect.gen(function* () {
        const turn = yield* claim;
        const ledger = yield* makeCircleAgentWriteLedger(turn.id);

        const firstPin = yield* ledger.admit({ kind: "bookmark", toolName: "PinToCircle" });
        const secondPin = yield* ledger.admit({ kind: "bookmark", toolName: "PinToCircle" });
        const checkBack = yield* ledger.admit({
          kind: "checkBack",
          toolName: "ScheduleCheckBack",
        });
        const state = yield* readTurnState(turn.id);

        expect(MAX_CIRCLE_WRITES).toEqual({ bookmark: 1, checkBack: 1 });
        expect(Option.isSome(firstPin)).toBe(true);
        expect(Option.isNone(secondPin)).toBe(true);
        expect(Option.isSome(checkBack)).toBe(true);
        expect(Option.map(state, ({ status }) => status)).toEqual(Option.some("acting"));
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "finishes an admitted write with its target",
    () =>
      Effect.gen(function* () {
        const turn = yield* claim;
        const ledger = yield* makeCircleAgentWriteLedger(turn.id);

        const admitted = yield* ledger.admit({ kind: "bookmark", toolName: "PinToCircle" });

        yield* ledger.finish({
          actionId: Option.getOrThrow(admitted),
          outcome: {
            status: "succeeded",
            targetUrl: Option.some("https://example.com/runbook"),
            targetRef: Option.some("Runbook"),
            failureCategory: Option.none(),
          },
        });

        expect(yield* listActions(turn.id)).toMatchObject([
          {
            kind: "bookmark",
            effect: "write",
            toolName: "PinToCircle",
            status: "succeeded",
            targetUrl: Option.some("https://example.com/runbook"),
            targetRef: Option.some("Runbook"),
          },
        ]);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );
});

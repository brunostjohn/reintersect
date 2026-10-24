import type { RecordDmReadsOptions } from "./types.ts";
import { Array, Effect, Option } from "effect";
import { recordActionFinished, recordActionStarted } from "#circleAgent/turnState";

export const recordDmReads = Effect.fn("circleAgent.dmReach.recordReads")(function* ({
  turnId,
  toolName,
  pairs,
}: RecordDmReadsOptions) {
  yield* Effect.annotateCurrentSpan({
    "circle_agent.turn_id": turnId,
    "circle_agent.dm_read_pairs": pairs.length,
  });
  yield* Effect.forEach(
    pairs,
    (pair) =>
      recordActionStarted({
        turnId,
        kind: "dmRead",
        effect: "read",
        toolkit: null,
        toolName,
        participantMemberIds: Array.dedupe(pair),
      }).pipe(
        Effect.tap((actionId) =>
          recordActionFinished({
            actionId,
            status: "succeeded",
            targetUrl: Option.none(),
            targetRef: Option.none(),
            failureCategory: Option.none(),
          }).pipe(
            Effect.catchAll((cause) =>
              Effect.logWarning("Could not finish a direct message read in the ledger", {
                turnId,
                cause,
              }),
            ),
          ),
        ),
      ),
    { discard: true },
  );
});

import type { RunPlacementPassOptions } from "#circleChat/types";
import { Array, Clock, Effect } from "effect";
import { structuringSettings } from "#circleChat/config";
import { loadTargetRows } from "#circleChat/load/rows";
import { failLoggedRequest, writePlacementLogRows } from "#circleChat/place/log";
import { FINAL_FAILURE, reasonRows } from "#circleChat/place/logRows";

export const abandonPlacementPass = Effect.fn("circleChat.place.abandon")(function* ({
  teamId,
  requestKey,
  pass,
  targetIds = [],
}: RunPlacementPassOptions) {
  const settings = yield* structuringSettings;
  const nowMs = yield* Clock.currentTimeMillis;

  const { rows } = yield* loadTargetRows({ teamId, requestKey, pass, targetIds, nowMs });

  yield* failLoggedRequest(requestKey);
  yield* writePlacementLogRows(
    reasonRows(
      {
        teamId,
        requestKey,
        pass,
        cards: [],
        targets: Array.map(rows, ({ id, filing }) => ({ messageId: id, filing })),
      },
      { pipeline: settings.primary, outcome: "failed", fallbackReason: FINAL_FAILURE },
    ),
  );
});

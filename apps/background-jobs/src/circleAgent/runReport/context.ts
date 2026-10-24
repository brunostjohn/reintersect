import type { CircleAgentContextTurn } from "#circleAgent/contextTypes";
import { Effect, Option, Schema } from "effect";
import { circleAgentModeTraits } from "#circleAgent/modes";
import { loadRunReportMaterial } from "./material";
import { loadRunEnd } from "./runEnd";
import { RunReportOriginSchema } from "./types";

export const reportsRun = (turn: Pick<CircleAgentContextTurn, "trigger">) =>
  circleAgentModeTraits(turn.trigger).source === "run";

export const loadRunReportForTurn = Effect.fn("circleAgent.runReport.forTurn")(function* (
  turn: Pick<CircleAgentContextTurn, "trigger" | "origin" | "postId">,
) {
  const origin = Option.filter(Schema.decodeUnknownOption(RunReportOriginSchema)(turn.origin), () =>
    reportsRun(turn),
  );
  const end = yield* Effect.transposeMapOption(origin, ({ runId, outcome }) =>
    loadRunEnd({ runId, failed: outcome === "failed" }),
  ).pipe(Effect.map(Option.flatten));

  return yield* Effect.transposeMapOption(
    Option.filter(end, ({ postId }) => postId === turn.postId),
    loadRunReportMaterial,
  );
});

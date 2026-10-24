import type { StatusPhase } from "@reintersect/chat-structuring/contract";
import type { StatusEvidence, WorkEvidence } from "@reintersect/chat-structuring/status";
import type { DoingEntry, SimulatedCard } from "#evals/structuring/status/types";
import { Array, Option, pipe, Record } from "effect";
import { statusStateOf } from "#circleChat/cards/status";

const startedByRun = ({ cause }: DoingEntry) =>
  cause._tag === "Work" && cause.source === "agentRun" && cause.state === "started";

const runPullRequests = (work: ReadonlyArray<WorkEvidence>, runId: string) => {
  const startedAtMs = Option.map(
    Array.findFirst(work, ({ workId, state }) => workId === runId && state === "started"),
    ({ atMs }) => atMs,
  );

  return pipe(
    Array.filter(work, ({ source }) => source === "pullRequest"),
    Array.groupBy(({ workId }) => workId),
    Record.values,
    Array.map(Array.lastNonEmpty),
    Array.filter(
      ({ state, atMs }) =>
        state === "started" ||
        (state === "succeeded" && Option.exists(startedAtMs, (startMs) => atMs >= startMs)),
    ),
  );
};

const finishedRunState = (card: SimulatedCard, runId: string) => {
  const pullRequests = runPullRequests(card.work, runId);
  const shipped = Array.some(pullRequests, ({ state }) => state === "succeeded");

  return {
    ...statusStateOf(card.state),
    openWork: [
      ...Array.filter([runId], () => Option.exists(card.doingEntry, startedByRun)),
      ...Array.filterMap(pullRequests, ({ workId, state }) =>
        Option.liftPredicate(workId, () => state === "started"),
      ),
    ],
    resumePhase: shipped
      ? "done"
      : Option.getOrElse(
          Option.map(card.doingEntry, ({ from }) => from),
          (): StatusPhase => "discussing",
        ),
  };
};

export const machineStateFor = (card: SimulatedCard, evidence: StatusEvidence) =>
  evidence._tag === "Work" &&
  evidence.source === "agentRun" &&
  evidence.state === "succeeded" &&
  card.state.phase === "doing"
    ? finishedRunState(card, evidence.workId)
    : statusStateOf(card.state);

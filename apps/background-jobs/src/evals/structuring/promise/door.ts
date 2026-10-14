import type { PromiseSource } from "@reintersect/chat-structuring/contract";
import type { PromiseGateDecision } from "#dmExtras/promises/gate";
import type { PlannedCall } from "#evals/structuring/frontier/estimate";
import type { PromiseDoor, PromiseExample } from "#evals/structuring/promise/types";
import { actOver } from "@reintersect/chat-structuring/status";
import { Array, Console, Effect, Option } from "effect";
import { gatePromiseLines } from "#dmExtras/promises/gate";
import { JEV_USD_PER_INPUT_TOKEN } from "#dmExtras/promises/gateLog";
import { PROMISE_GATE_QUESTIONS } from "#dmExtras/promises/jevQuestions";
import { promiseGateJevState } from "#dmExtras/promises/jevState";
import { FRONTIER_CONCURRENCY } from "#evals/structuring/frontier/call";
import { promiseScopeOf } from "#evals/structuring/promise/input";

const JEV_DOOR_SOURCES: ReadonlyArray<PromiseSource> = ["dm", "circleChat"];

const JEV_DOOR_QUESTIONS = JSON.stringify(PROMISE_GATE_QUESTIONS);

export const usesJevDoor = (door: PromiseDoor, example: PromiseExample) =>
  door === "production" && Array.contains(JEV_DOOR_SOURCES, example.source);

export const plannedDoorCalls = (model: string, examples: ReadonlyArray<PromiseExample>) =>
  Array.flatMap(examples, (example) =>
    Array.map(
      example.messages,
      (message, position): PlannedCall => ({
        label: "promise door jev",
        model,
        reasoning: "none",
        prompt: `${JSON.stringify(
          promiseGateJevState({
            source: example.source,
            message,
            earlier: Array.take(example.messages, position),
            open: promiseScopeOf(example).open,
            people: example.people,
            timeZones: example.timeZones,
          }),
        )}${JEV_DOOR_QUESTIONS}`,
        outputTokens: 0,
      }),
    ),
  );

const doorFlaggedBy = (decisions: ReadonlyArray<PromiseGateDecision>) =>
  Array.filterMap(decisions, ({ messageId, flagged, via }) =>
    Option.liftPredicate(messageId, () => flagged && via === "jev"),
  );

const openDoor = (example: PromiseExample) =>
  Effect.map(
    gatePromiseLines({
      source: example.source,
      acted: actOver(example.messages),
      isNew: () => true,
      structured: [],
      open: promiseScopeOf(example).open,
      people: example.people,
      timeZones: example.timeZones,
    }),
    ({ decisions }) => ({
      example: { ...example, doorFlagged: doorFlaggedBy(decisions) },
      decisions,
    }),
  );

export const openProductionDoor = Effect.fn("evals.structuring.promise.door")(function* (
  examples: ReadonlyArray<PromiseExample>,
) {
  const opened = yield* Effect.forEach(
    examples,
    (example) =>
      Effect.if(usesJevDoor("production", example), {
        onTrue: () => openDoor(example),
        onFalse: () => Effect.succeed({ example, decisions: Array.empty<PromiseGateDecision>() }),
      }),
    { concurrency: FRONTIER_CONCURRENCY },
  );
  const decisions = Array.flatMap(opened, (entry) => entry.decisions);
  const count = (via: PromiseGateDecision["via"]) =>
    Array.filter(decisions, (decision) => decision.via === via).length;
  const inputTokens = Array.reduce(
    decisions,
    0,
    (sum, decision) => sum + (decision.inputTokens ?? 0),
  );

  yield* Console.log(
    `door production: Jev asked about ${count("jev")} lines without a cue and sent ${
      doorFlaggedBy(decisions).length
    } of them to the model, ${count("jevUnavailable")} unavailable, ${count("jevFailed")} failed, $${(
      inputTokens * JEV_USD_PER_INPUT_TOKEN
    ).toFixed(4)}`,
  );

  return Array.map(opened, (entry) => entry.example);
});

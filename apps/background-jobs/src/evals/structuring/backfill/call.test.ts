import type {
  AssignAnswer,
  AssignCall,
  AssignModel,
  BackfillBatchRecord,
} from "#evals/structuring/backfill/types";
import { describe, expect, it } from "@effect/vitest";
import { corpusById } from "@reintersect/chat-structuring/corpus";
import { chatMessagesAt } from "@reintersect/chat-structuring/script";
import { circlesOf } from "@reintersect/chat-structuring/simulate";
import { Array, Effect, Option, Ref } from "effect";
import { STREAM_WINDOW } from "#circleChat/constants";
import { promptText } from "#circleChat/prompts/cache";
import { oldestFirst } from "#evals/structuring/backfill/batches";
import { EMPTY_OUTPUT, NO_USAGE, runBackfillAssign } from "#evals/structuring/backfill/call";
import { backfillRequest } from "#evals/structuring/backfill/request";
import { BackfillCallError } from "#evals/structuring/backfill/types";
import { peopleOf } from "#evals/structuring/cardTasks/conversation";

const SCRIPT = Option.getOrThrow(corpusById("run-to-done"));

const TARGETS = 5;

const batch = () => {
  const history = Array.sort(chatMessagesAt(SCRIPT, Number.POSITIVE_INFINITY), oldestFirst);

  return {
    pass: "place" as const,
    request: backfillRequest({
      circle: Array.unsafeGet(circlesOf(SCRIPT), 0),
      messages: history,
      labels: new Map(),
      titles: new Map(),
      retrieve: () => [],
      streamWindow: STREAM_WINDOW,
      pass: "place",
      batchId: "batch",
      targets: Option.getOrThrow(
        Array.match(Array.take(history, TARGETS), {
          onEmpty: () => Option.none(),
          onNonEmpty: Option.some,
        }),
      ),
    }).request,
  };
};

const aliasesOf = (call: AssignCall) =>
  Array.filter(
    (/## Place these messages\n(.*)/.exec(promptText(call.prompt))?.[1] ?? "").split(", "),
    (alias) => alias !== "",
  );

const answered = (aliases: ReadonlyArray<string>): AssignAnswer => ({
  outcome: "answered",
  value: {
    assignments: Array.map(aliases, (message) => ({
      message,
      conversation: "N1",
      confidence: 0.9,
    })),
    newConversations: [{ key: "N1", titleHint: "Release checklist" }],
  },
  usage: { ...NO_USAGE, inputTokens: Option.some(100), outputTokens: Option.some(20) },
  costUsd: Option.some(0),
});

const MALFORMED: AssignAnswer = {
  outcome: "malformed",
  value: EMPTY_OUTPUT,
  usage: NO_USAGE,
  costUsd: Option.none(),
};

const modelOf = (
  answers: ReadonlyArray<(call: AssignCall) => Effect.Effect<AssignAnswer, BackfillCallError>>,
  calls: Ref.Ref<number>,
): AssignModel<never> => ({
  kind: "subscription",
  provider: "Fake",
  model: "fake",
  reasoning: { place: "low", recheck: "medium" },
  generate: (call) =>
    Ref.getAndUpdate(calls, (count) => count + 1).pipe(
      Effect.flatMap((count) =>
        Option.match(Array.get(answers, count), {
          onNone: () => Effect.dieMessage("unexpected model call"),
          onSome: (answer) => answer(call),
        }),
      ),
    ),
});

const run = (answers: Parameters<typeof modelOf>[0]) =>
  Effect.gen(function* () {
    const calls = yield* Ref.make(0);
    const ledger = yield* Ref.make<ReadonlyArray<BackfillBatchRecord>>([]);

    const answer = yield* runBackfillAssign({
      model: modelOf(answers, calls),
      batch: batch(),
      people: peopleOf(SCRIPT),
      ledger,
    });

    return { answer, calls: yield* Ref.get(calls), records: yield* Ref.get(ledger) };
  });

describe("backfill assign call", () => {
  it.effect("repairs an answer that leaves a message out, as runFrontier does", () =>
    Effect.gen(function* () {
      const { answer, calls, records } = yield* run([
        (call) => Effect.succeed(answered(Array.take(aliasesOf(call), TARGETS - 1))),
        (call) => Effect.succeed(answered(aliasesOf(call))),
      ]);

      expect(calls).toBe(2);
      expect(answer.result.placements.length).toBe(TARGETS);
      expect(answer.failedIds).toEqual([]);
      expect(answer.newConversations).toEqual([{ key: "N1", titleHint: "Release checklist" }]);
      expect(records).toMatchObject([
        {
          pass: "place",
          targets: TARGETS,
          unplaced: 0,
          calls: [
            { kind: "initial", outcome: "answered", aliasErrors: 1 },
            { kind: "repair", outcome: "answered", aliasErrors: 0 },
          ],
        },
      ]);
    }),
  );

  it.effect("repairs an unparseable answer and records it as malformed", () =>
    Effect.gen(function* () {
      const { answer, records } = yield* run([
        () => Effect.succeed(MALFORMED),
        (call) => Effect.succeed(answered(aliasesOf(call))),
      ]);

      expect(answer.result.placements.length).toBe(TARGETS);
      expect(Array.map(records[0]?.calls ?? [], ({ outcome }) => outcome)).toEqual([
        "malformed",
        "answered",
      ]);
    }),
  );

  it.effect("leaves every target unplaced when the call fails", () =>
    Effect.gen(function* () {
      const { answer, calls, records } = yield* run([
        () => Effect.fail(new BackfillCallError({ reason: "AiGenerationError" })),
      ]);

      expect(calls).toBe(1);
      expect(answer.result.placements).toEqual([]);
      expect(answer.failedIds.length).toBe(TARGETS);
      expect(records).toMatchObject([
        {
          unplaced: TARGETS,
          calls: [{ outcome: "failed", failure: Option.some("AiGenerationError") }],
        },
      ]);
    }),
  );
});

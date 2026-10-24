import type { ChatMessage } from "@reintersect/chat-structuring/contract";
import type { DmModelRequest, DmModelResponse } from "#dmExtras/types";
import type { PromiseRunRow } from "#evals/structuring/promise/artifact";
import type { PromiseExample } from "#evals/structuring/promise/types";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { Array, ConfigProvider, Effect, Layer, Option, Redacted, Ref, Schema } from "effect";
import { PROMISE_MIN_CONFIDENCE } from "#dmExtras/constants";
import { DmTaskModel } from "#dmExtras/model";
import { readingLinesClear } from "#dmExtras/promises/standaloneTestFixtures";
import { runPromiseExamples } from "#evals/structuring/promise/run";
import { promiseReportOf } from "#evals/structuring/promise/summary";

const STARTED_AT_MS = Date.parse("2026-10-13T14:05:00.000Z");

const MINUTE_MS = 60_000;

const CALL_COST_USD = 0.002;

const testLayer = Layer.mergeAll(
  AiObservabilityDisabled,
  OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
    Layer.provide(FetchHttpClient.layer),
  ),
);

const message = (id: string, authorId: string, text: string): ChatMessage => ({
  id,
  authorId,
  authorKind: "member",
  createdAt: new Date(STARTED_AT_MS + (id.endsWith("m1") ? MINUTE_MS : 0)).toISOString(),
  text,
  mentions: [],
  references: [],
  attachments: [],
  reactions: [],
  source: "native",
});

const example = (
  id: string,
  messages: ReadonlyArray<ChatMessage>,
  overrides: Partial<PromiseExample> = {},
): PromiseExample => ({
  id,
  set: "tuning",
  kind: "window",
  source: "dm",
  category: "plain",
  at: new Date(STARTED_AT_MS + 2 * MINUTE_MS).toISOString(),
  people: { ada: "Ada", kai: "Kai" },
  timeZones: {},
  messages,
  stored: [],
  gold: [],
  closed: [],
  decoyMessageIds: [],
  doorFlagged: [],
  ...overrides,
});

const DECK = example("deck", [
  message("deck/m0", "ada", "can you send me the launch deck?"),
  message("deck/m1", "kai", "I'll send the deck tonight"),
]);

const QUIET = example("quiet", [message("quiet/m0", "ada", "lunch?")]);

const REPORT = example(
  "report",
  [
    message("report/m0", "ada", "is the capacity report still on for Friday?"),
    message("report/m1", "kai", "it's slipping, I'll have it Monday instead"),
  ],
  {
    kind: "stored",
    category: "storedChange",
    stored: [
      {
        alias: "P1",
        ownerId: "kai",
        counterpartIds: ["ada"],
        text: "Send Ada the capacity report",
        dueAt: "2026-10-16T17:00:00.000Z",
        dueDate: "2026-10-16",
        saidAt: "2026-10-12T10:00:00.000Z",
        expected: { kind: "redate", messageId: "report/m1", dueDate: "2026-10-19", route: null },
      },
    ],
  },
);

interface PromiseEntryOptions {
  readonly key: string;
  readonly messageId: string;
  readonly confidence: number;
}

const promise = ({ key, messageId, confidence }: PromiseEntryOptions) => ({
  key,
  messageId,
  ownerId: "kai",
  counterpartIds: ["ada"],
  text: "Send the launch deck",
  due: { date: "2026-10-13", time: null },
  confidence,
  replaces: null,
});

const scriptedModel = (answers: ReadonlyArray<unknown>, asked: Ref.Ref<number>) =>
  readingLinesClear(
    DmTaskModel.of({
      generate: <A, I extends Record<string, unknown>>({ schema }: DmModelRequest<A, I>) =>
        Ref.getAndUpdate(asked, (count) => count + 1).pipe(
          Effect.map(
            (before): DmModelResponse<A> => ({
              value: Schema.decodeUnknownOption(schema)(answers[before]),
              costUsd: Option.some(CALL_COST_USD),
            }),
          ),
        ),
    }),
  );

const promiseCalls = (row: PromiseRunRow | undefined) =>
  Array.filter(row?.calls ?? [], ({ pass }) => pass === "promise");

interface RunOptions {
  readonly examples: ReadonlyArray<PromiseExample>;
  readonly answers: ReadonlyArray<unknown>;
}

const run = Effect.fn("test.runPromiseExamples")(function* ({ examples, answers }: RunOptions) {
  const asked = yield* Ref.make(0);

  const rows = yield* runPromiseExamples(examples).pipe(
    Effect.provideService(DmTaskModel, scriptedModel(answers, asked)),
    Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
  );

  return { rows, asked: yield* Ref.get(asked) };
});

const parityMismatches = (
  examples: ReadonlyArray<PromiseExample>,
  rows: Parameters<typeof promiseReportOf>[0]["rows"],
) =>
  promiseReportOf({
    set: "tuning",
    examples,
    rows,
    minConfidence: PROMISE_MIN_CONFIDENCE,
    productionMinConfidence: PROMISE_MIN_CONFIDENCE,
  }).integrity.parityMismatches;

describe("runPromiseExamples", () => {
  it.effect(
    "sends only the lines the prefilter picks through production and keeps every candidate the model returned",
    () =>
      Effect.gen(function* () {
        const { rows, asked } = yield* run({
          examples: [DECK, QUIET],
          answers: [
            {
              promises: [
                promise({ key: "N1", messageId: "deck/m1", confidence: 0.9 }),
                promise({ key: "N2", messageId: "deck/m1", confidence: 0.6 }),
              ],
              withdrawals: [],
            },
          ],
        });
        const [deck, quiet] = rows;

        expect(asked).toBe(1);
        expect(deck).toMatchObject({ exampleId: "deck", outcome: "ran", targetIds: ["deck/m1"] });
        expect(Array.map(promiseCalls(deck), ({ call, costUsd }) => [call, costUsd])).toEqual([
          ["initial", CALL_COST_USD],
        ]);
        expect(
          Array.map(deck?.calls[0]?.answer?.promises ?? [], ({ confidence }) => confidence),
        ).toEqual([0.9, 0.6]);
        expect(
          Array.map(deck?.settled.promises ?? [], ({ confidence, dueAt }) => [confidence, dueAt]),
        ).toEqual([[0.9, "2026-10-13T17:00:00.000Z"]]);
        expect(quiet).toMatchObject({ exampleId: "quiet", outcome: "noTargets", calls: [] });
        expect(parityMismatches([DECK, QUIET], rows)).toBe(0);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "records the repair call and scores the repaired answer",
    () =>
      Effect.gen(function* () {
        const { rows, asked } = yield* run({
          examples: [DECK],
          answers: [
            {
              promises: [
                {
                  ...promise({ key: "N1", messageId: "deck/m0", confidence: 0.9 }),
                  ownerId: "ada",
                  counterpartIds: ["kai"],
                },
              ],
              withdrawals: [],
            },
            {
              promises: [promise({ key: "N1", messageId: "deck/m1", confidence: 0.8 })],
              withdrawals: [],
            },
          ],
        });
        const [deck] = rows;

        expect(asked).toBe(2);
        expect(Array.map(promiseCalls(deck), ({ call }) => call)).toEqual(["initial", "repair"]);
        expect(Array.map(deck?.settled.promises ?? [], ({ messageId }) => messageId)).toEqual([
          "deck/m1",
        ]);
        expect(parityMismatches([DECK], rows)).toBe(0);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "passes a stored promise in as an open promise and records the change production settled",
    () =>
      Effect.gen(function* () {
        const { rows, asked } = yield* run({
          examples: [REPORT],
          answers: [
            {
              promises: [
                {
                  ...promise({ key: "N1", messageId: "report/m1", confidence: 0.9 }),
                  text: "Send Ada the capacity report",
                  due: { date: "2026-10-19", time: null },
                  replaces: "P1",
                },
              ],
              withdrawals: [],
            },
          ],
        });
        const [report] = rows;

        expect(asked).toBe(1);
        expect(report?.settled.promises).toEqual([]);
        expect(
          Array.map(report?.settled.revisions ?? [], ({ alias, dueAt }) => [alias, dueAt]),
        ).toEqual([["P1", "2026-10-19T17:00:00.000Z"]]);
        expect(parityMismatches([REPORT], rows)).toBe(0);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

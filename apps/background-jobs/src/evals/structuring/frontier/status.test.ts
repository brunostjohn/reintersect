import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient, FileSystem, Path } from "@effect/platform";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { AiObservabilityDisabled, TypeSafe } from "@reintersect/effect/services";
import { Array, Effect, type Schema as EffectSchema, Layer, Option, Redacted } from "effect";
import { vi } from "vitest";
import { AGREED_JEV_QUESTIONS_VERSION } from "#circleChat/agreed/questions";
import { ANSWER_ANCHOR_LABEL } from "#evals/structuring/frontier/jev";
import { runStatusFrontier, statusFrontierCalls } from "#evals/structuring/frontier/status";
import { STATUS_RESOLUTION } from "#evals/structuring/status/run";

interface MockGenerateOptions<A, I, R> {
  readonly schema: EffectSchema.Schema<A, I, R>;
  readonly prompt: string;
}

const model = vi.hoisted(() => {
  const state = { agreed: true, settledCalls: 0 };

  return {
    state,
    answer: (prompt: string) => {
      if (
        !prompt.startsWith("You decide whether a conversation in a team chat reached agreement")
      ) {
        return {
          statusId: "discussing",
          waitingOn: [],
          waitingOnRoom: false,
          evidenceMessageIds: [],
          confidence: 0.7,
        };
      }

      state.settledCalls += 1;

      return {
        agreed: state.agreed,
        statement: "Retry for 24 hours, then dead letter with a replay button",
        evidenceMessageIds: [...prompt.split("\nMessages:\n")[1].matchAll(/^\[([^\]]+)\]/gm)].map(
          ([, id]) => id,
        ),
        confidence: 0.9,
      };
    },
  };
});

vi.mock("#ai", async () => {
  const { Effect: EffectRuntime, Schema } = await import("effect");

  return {
    REASONING_EFFORTS: ["none", "minimal", "low", "medium", "high", "xhigh"],
    generateObject: <A, I, R>({ schema, prompt }: MockGenerateOptions<A, I, R>) =>
      Schema.decodeUnknown(schema)(model.answer(prompt)).pipe(
        EffectRuntime.map((value) => ({ value, usage: {}, costUsd: 0.01 })),
      ),
  };
});

vi.mock("#evals/documents/catalog", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#evals/documents/catalog")>();
  const { Effect: EffectRuntime } = await import("effect");

  return {
    ...actual,
    loadOpenRouterCatalog: () => EffectRuntime.succeed({ data: [], undecodedModels: 0 }),
  };
});

const jev = { proposal: 0.9, requests: 0 };

const testLayer = Layer.mergeAll(
  BunContext.layer,
  FetchHttpClient.layer,
  AiObservabilityDisabled,
  OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
    Layer.provide(FetchHttpClient.layer),
  ),
  Layer.succeed(
    TypeSafe,
    TypeSafe.make({
      isConfigured: true,
      systemOne: () =>
        Effect.sync(() => {
          jev.requests += 1;

          return {
            model: "jev-test",
            answers: {
              agreed: { type: "noul", noul: 0.95 },
              proposal: { type: "noul", noul: jev.proposal },
              pushback: { type: "noul", noul: 0.05 },
            },
            usage: { input_tokens: 300, output_tokens: 3 },
          };
        }) as never,
    }),
  ),
);

const AGREED_MOMENT = {
  scriptId: "waiting-on-kai",
  conversation: "webhook-timeouts",
  atMs: 5_925_000,
};

interface ArtifactRow {
  readonly scriptId: string;
  readonly conversation: string;
  readonly atMs: number;
  readonly predicted: { readonly phase: string; readonly waitingOn: ReadonlyArray<string> };
  readonly withoutJev: { readonly phase: string; readonly waitingOn: ReadonlyArray<string> };
  readonly anchor: {
    readonly predicted: string | null;
    readonly gold: ReadonlyArray<string>;
  } | null;
  readonly settled: { readonly trigger: "candidate" | "signal" } | null;
}

const runWithSettled = Effect.fn("test.runWithSettled")(function* (
  agreed: boolean,
  jevProposal = 0.9,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const directory = yield* fileSystem.makeTempDirectoryScoped();

  model.state.agreed = agreed;
  model.state.settledCalls = 0;
  jev.proposal = jevProposal;
  jev.requests = 0;

  yield* runStatusFrontier({
    task: "status",
    pipeline: "frontier",
    allowPaid: true,
    out: Option.some(directory),
  });

  const artifact = JSON.parse(yield* fileSystem.readFileString(path.join(directory, "run.json")));
  const rows: ReadonlyArray<ArtifactRow> = artifact.rows;

  const moment = Array.findFirst(
    rows,
    ({ scriptId, conversation, atMs }) =>
      scriptId === AGREED_MOMENT.scriptId &&
      conversation === AGREED_MOMENT.conversation &&
      atMs === AGREED_MOMENT.atMs,
  );

  return {
    identity: artifact.identity,
    anchors: artifact.score.anchors,
    settledCalls: model.state.settledCalls,
    jevRequests: jev.requests,
    snapshots: artifact.snapshots.length,
    triggers: Array.dedupe(
      Array.filterMap(rows, ({ settled }) =>
        Option.map(Option.fromNullable(settled), ({ trigger }) => trigger),
      ),
    ),
    agreedMoment: Option.map(moment, ({ predicted }) => predicted),
    withoutJev: Option.map(moment, ({ withoutJev }) => withoutJev),
    agreedAnchor: Option.flatMap(moment, ({ anchor }) => Option.fromNullable(anchor)),
  };
});

describe("frontier status run resolves each snapshot the way a card refresh does", () => {
  it.scoped(
    "reaches Agreed through a settled answer that confirms the proposal, anchors it on the gold proposal, and makes exactly the settled calls the dry run counted",
    () =>
      Effect.gen(function* () {
        const {
          identity,
          anchors,
          settledCalls,
          jevRequests,
          agreedMoment,
          agreedAnchor,
          triggers,
        } = yield* runWithSettled(true);
        const planned = yield* statusFrontierCalls;
        const plannedSettled = Array.filter(planned, ({ label }) => label === "settled");
        const plannedJev = Array.filter(planned, ({ label }) => label === "jev agreed");
        const plannedAnchors = Array.filter(planned, ({ label }) => label === ANSWER_ANCHOR_LABEL);

        expect(agreedMoment).toEqual(Option.some({ phase: "agreed", waitingOn: [] }));
        expect(agreedAnchor).toEqual(
          Option.some({ predicted: "w055", gold: ["w055", "w056", "w057", "w058"] }),
        );
        expect(anchors.scored).toBeGreaterThan(0);
        expect([...triggers].sort()).toEqual(["candidate", "signal"]);
        expect(settledCalls).toBe(plannedSettled.length);
        expect(settledCalls).toBeGreaterThan(0);
        expect(jevRequests).toBeGreaterThanOrEqual(plannedJev.length);
        expect(jevRequests).toBeLessThanOrEqual(plannedJev.length + plannedAnchors.length);
        expect(plannedAnchors.length).toBeGreaterThan(0);
        expect(jevRequests).toBeGreaterThan(0);
        expect(identity).toMatchObject({
          resolution: STATUS_RESOLUTION,
          jev: { questionsVersion: AGREED_JEV_QUESTIONS_VERSION },
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 120_000 },
  );

  it.scoped(
    "holds the agreed moment back when Jev says the proposal proposes nothing, and records the settled-alone reading beside it",
    () =>
      Effect.gen(function* () {
        const { agreedMoment, withoutJev, snapshots } = yield* runWithSettled(true, 0.1);

        expect(agreedMoment).toEqual(Option.some({ phase: "discussing", waitingOn: [] }));
        expect(withoutJev).toEqual(Option.some({ phase: "agreed", waitingOn: [] }));
        expect(snapshots).toBeGreaterThan(0);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 120_000 },
  );

  it.scoped(
    "stays Discussing when the settled answer says the proposal wasn't agreed",
    () =>
      Effect.gen(function* () {
        const { agreedMoment } = yield* runWithSettled(false);

        expect(agreedMoment).toEqual(Option.some({ phase: "discussing", waitingOn: [] }));
      }).pipe(Effect.provide(testLayer)),
    { timeout: 120_000 },
  );
});

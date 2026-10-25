import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient, FileSystem, Path } from "@effect/platform";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { Array, Effect, type Schema as EffectSchema, Layer, Option, Redacted } from "effect";
import { vi } from "vitest";
import { runStatusFrontier, statusFrontierCalls } from "#evals/structuring/frontier/status";
import { STATUS_RESOLUTION } from "#evals/structuring/status/run";

interface MockGenerateOptions<A, I, R> {
  readonly schema: EffectSchema.Schema<A, I, R>;
  readonly prompt: string;
}

const model = vi.hoisted(() => {
  const state = { agreed: true, settledCalls: 0 };
  const proposalId = "w055";
  const acceptanceIds = ["w056", "w057", "w058"];

  return {
    state,
    answer: (prompt: string) => {
      if (
        !prompt.startsWith(
          "You read one conversation from a team chat and list what people put forward",
        )
      ) {
        return {
          statusId: "discussing",
          waitingOn: [],
          waitingOnRoom: false,
          evidenceMessageIds: [],
          confidence: 0.7,
          relayed: [],
        };
      }

      state.settledCalls += 1;

      const ids = [...prompt.split("\nMessages:\n")[1].matchAll(/^\[([^\]]+)\]/gm)].map(
        ([, id]) => id,
      );

      return {
        proposals:
          state.agreed && ids.includes(proposalId)
            ? [
                {
                  proposalId,
                  kind: "plan",
                  commits: true,
                  acceptanceIds: acceptanceIds.filter((id) => ids.includes(id)),
                  objectionIds: [],
                  statement: "Retry for 24 hours, then dead letter with a replay button",
                },
              ]
            : [],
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

const testLayer = Layer.mergeAll(
  BunContext.layer,
  FetchHttpClient.layer,
  AiObservabilityDisabled,
  OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
    Layer.provide(FetchHttpClient.layer),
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
  readonly anchor: {
    readonly predicted: string | null;
    readonly gold: ReadonlyArray<string>;
  } | null;
  readonly settled: {
    readonly trigger: "candidate" | "signal";
    readonly agreed: boolean;
    readonly valid: boolean;
  } | null;
}

const runWithSettled = Effect.fn("test.runWithSettled")(function* (agreed: boolean) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const directory = yield* fileSystem.makeTempDirectoryScoped();

  model.state.agreed = agreed;
  model.state.settledCalls = 0;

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
    triggers: Array.dedupe(
      Array.filterMap(rows, ({ settled }) =>
        Option.map(Option.fromNullable(settled), ({ trigger }) => trigger),
      ),
    ),
    agreedMoment: Option.map(moment, ({ predicted }) => predicted),
    agreedAnchor: Option.flatMap(moment, ({ anchor }) => Option.fromNullable(anchor)),
    agreedSettled: Option.map(
      Option.flatMap(moment, ({ settled }) => Option.fromNullable(settled)),
      (trace) => ({ agreed: trace.agreed, valid: trace.valid }),
    ),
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
          agreedMoment,
          agreedAnchor,
          agreedSettled,
          triggers,
        } = yield* runWithSettled(true);
        const planned = yield* statusFrontierCalls;
        const plannedSettled = Array.filter(planned, ({ label }) => label === "settled");

        expect(agreedMoment).toEqual(Option.some({ phase: "agreed", waitingOn: [] }));
        expect(agreedAnchor).toEqual(
          Option.some({ predicted: "w055", gold: ["w055", "w056", "w057", "w058"] }),
        );
        expect(agreedSettled).toEqual(Option.some({ agreed: true, valid: true }));
        expect(anchors.scored).toBeGreaterThan(0);
        expect([...triggers].sort()).toEqual(["candidate", "signal"]);
        expect(settledCalls).toBe(plannedSettled.length);
        expect(settledCalls).toBeGreaterThan(0);
        expect(identity).toMatchObject({ resolution: STATUS_RESOLUTION });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 120_000 },
  );

  it.scoped(
    "stays Discussing when the settled answer names no proposal",
    () =>
      Effect.gen(function* () {
        const { agreedMoment, agreedSettled } = yield* runWithSettled(false);

        expect(agreedMoment).toEqual(Option.some({ phase: "discussing", waitingOn: [] }));
        expect(agreedSettled).toEqual(Option.some({ agreed: false, valid: true }));
      }).pipe(Effect.provide(testLayer)),
    { timeout: 120_000 },
  );
});

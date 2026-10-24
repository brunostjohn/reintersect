import type { AmbientRunIdentity, AmbientRunRow } from "#evals/structuring/ambient/artifact";
import type { BuiltAmbientWindow } from "#evals/structuring/ambient/build";
import type { PlannedCall } from "#evals/structuring/frontier/estimate";
import type { LaneRescoreOptions, LaneRunOptions } from "#evals/structuring/lanes/types";
import { CORPUS_VERSION } from "@reintersect/chat-structuring/corpus";
import { TypeSafe } from "@reintersect/effect/services";
import { Array, Console, Effect, Option } from "effect";
import { askJevAboutConversation } from "#circleChat/ambient/jev";
import {
  AMBIENT_JEV_QUESTIONS,
  AMBIENT_JEV_QUESTIONS_VERSION,
  ambientJevModel,
} from "#circleChat/ambient/questions";
import { readJsonFixture } from "#evals/corpus";
import { AMBIENT_RUN_MODE, AmbientRunArtifactSchema } from "#evals/structuring/ambient/artifact";
import { buildAmbientWindow } from "#evals/structuring/ambient/build";
import { ambientBalance, ambientDatasetIssues } from "#evals/structuring/ambient/dataset";
import {
  ambientIdentityLine,
  ambientVersionWarnings,
  renderAmbientBalance,
  renderAmbientReport,
} from "#evals/structuring/ambient/report";
import { ambientReportOf } from "#evals/structuring/ambient/score";
import { AMBIENT_WINDOWS, AMBIENT_WINDOWS_VERSION } from "#evals/structuring/ambient/windows/index";
import { suiteDirectory, timestampedName, writeRunArtifact } from "#evals/structuring/artifacts";
import { FRONTIER_CONCURRENCY } from "#evals/structuring/frontier/call";
import { gatePaidRun, PaidRunRefusedError } from "#evals/structuring/frontier/estimate";
import { issueLines, jevEstimateLine, requireCleanDataset } from "#evals/structuring/lanes/shared";

const AMBIENT_CALL_LABEL = "ambient jev";

const QUESTIONS_TEXT = JSON.stringify(AMBIENT_JEV_QUESTIONS);

export const AMBIENT_CAP_NOTE =
  "the eval calls askJevAboutConversation directly, so it never reads or adds to the AMBIENT_JEV_DAILY_CALLS_CAP counter";

const plannedCall =
  (model: string) =>
  ({ state }: BuiltAmbientWindow): PlannedCall => ({
    label: AMBIENT_CALL_LABEL,
    model,
    reasoning: "none",
    prompt: `${JSON.stringify(state)}${QUESTIONS_TEXT}`,
    outputTokens: 0,
  });

const requireJev = Effect.gen(function* () {
  const typeSafe = yield* TypeSafe;

  if (!typeSafe.isConfigured) {
    return yield* new PaidRunRefusedError({
      message:
        "Jev is not configured, so every ambient window would fail closed. Set TYPESAFE_API_KEY before a paid run.",
    });
  }
});

const builtWindows = () => Array.getRights(Array.map(AMBIENT_WINDOWS, buildAmbientWindow));

const plannedAmbient = Effect.gen(function* () {
  const model = yield* ambientJevModel;

  yield* requireCleanDataset({ suite: "ambient", issues: ambientDatasetIssues(AMBIENT_WINDOWS) });

  const windows = builtWindows();

  return { model, windows, calls: Array.map(windows, plannedCall(model)) };
});

export const runAmbientDryRun = Effect.gen(function* () {
  const model = yield* ambientJevModel;

  const issues = ambientDatasetIssues(AMBIENT_WINDOWS);

  yield* Console.log(
    Array.join(
      [
        `structuring ambient dry-run: windows ${AMBIENT_WINDOWS_VERSION} on corpus ${CORPUS_VERSION}, questions ${AMBIENT_JEV_QUESTIONS_VERSION}, ${model}`,
        ...renderAmbientBalance(ambientBalance(AMBIENT_WINDOWS)),
        `planned: ${jevEstimateLine(Array.map(builtWindows(), plannedCall(model)))}`,
        ...issueLines(issues),
        `no Jev call was made; ${AMBIENT_CAP_NOTE}`,
      ],
      "\n",
    ),
  );

  yield* requireCleanDataset({ suite: "ambient", issues });
});

export const estimateAmbientRun = Effect.flatMap(plannedAmbient, ({ calls }) =>
  gatePaidRun({ calls, allowPaid: false }),
);

const askWindow =
  (model: string) =>
  ({ window, state }: BuiltAmbientWindow) =>
    askJevAboutConversation({ state, model }).pipe(
      Effect.map(
        (verdict): AmbientRunRow => ({
          windowId: window.id,
          outcome: "answered",
          answers: verdict.answers,
          reason: null,
          inputTokens: verdict.inputTokens,
          latencyMs: verdict.latencyMs,
        }),
      ),
      Effect.catchTag("AmbientJevError", ({ outcome, reason }) =>
        Effect.succeed<AmbientRunRow>({
          windowId: window.id,
          outcome: "failed",
          answers: null,
          reason: `${outcome}: ${reason}`,
          inputTokens: null,
          latencyMs: null,
        }),
      ),
    );

export const runAmbientPaid = Effect.fn("evals.structuring.ambient.run")(function* (
  options: LaneRunOptions,
) {
  const { model, windows, calls } = yield* plannedAmbient;

  yield* gatePaidRun({ calls, allowPaid: options.allowPaid });
  yield* requireJev;

  const rows = yield* Effect.forEach(windows, askWindow(model), {
    concurrency: FRONTIER_CONCURRENCY,
  });
  const identity: AmbientRunIdentity = {
    windowsVersion: AMBIENT_WINDOWS_VERSION,
    corpusVersion: CORPUS_VERSION,
    questionsVersion: AMBIENT_JEV_QUESTIONS_VERSION,
    model,
  };
  const report = ambientReportOf({ windows: AMBIENT_WINDOWS, rows });
  const name = yield* timestampedName("ambient");
  const artifact = yield* writeRunArtifact({
    directory: Option.getOrElse(options.out, () => `${suiteDirectory("ambient")}/${name}`),
    artifact: { mode: AMBIENT_RUN_MODE, identity, integrity: report.integrity, rows },
  });

  yield* Console.log(
    Array.join(
      [
        `structuring ambient run: ${ambientIdentityLine(identity)}`,
        ...renderAmbientReport(report),
        `artifact ${artifact}; rerun the grid without Jev with: ambient grid --artifact=${artifact}`,
        AMBIENT_CAP_NOTE,
      ],
      "\n",
    ),
  );

  return report;
});

export const runAmbientGrid = Effect.fn("evals.structuring.ambient.grid")(function* ({
  artifact,
}: LaneRescoreOptions) {
  const { identity, rows } = yield* readJsonFixture(artifact, AmbientRunArtifactSchema);

  const report = ambientReportOf({ windows: AMBIENT_WINDOWS, rows });

  yield* Console.log(
    Array.join(
      [
        `structuring ambient grid ${artifact}: ${ambientIdentityLine(identity)}`,
        ...ambientVersionWarnings(identity),
        ...renderAmbientReport(report),
        "no Jev call was made",
      ],
      "\n",
    ),
  );

  return report;
});

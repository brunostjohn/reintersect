import type { PromiseRunIdentity } from "#evals/structuring/promise/artifact";
import type { PromiseRescoreOptions } from "#evals/structuring/promise/types";
import { Array, Console, Effect, Option } from "effect";
import { PROMISE_PROMPT_VERSION } from "#dmExtras/constants";
import { readJsonFixture } from "#evals/corpus";
import { PromiseRunArtifactSchema } from "#evals/structuring/promise/artifact";
import { PROMISE_SET_VERSION, promiseExamples } from "#evals/structuring/promise/examples";
import { enforcePromiseGate, renderPromiseGate } from "#evals/structuring/promise/gate";
import { promiseIdentityLine, renderPromiseReport } from "#evals/structuring/promise/report";
import { promiseReportOf } from "#evals/structuring/promise/summary";

const promiseVersionWarnings = ({ examplesVersion, promptVersion }: PromiseRunIdentity) => [
  ...(examplesVersion === PROMISE_SET_VERSION
    ? []
    : [
        `warning: the run used labelled set ${examplesVersion}, the code now has ${PROMISE_SET_VERSION}; rows are matched to today's labels by example id`,
      ]),
  ...(promptVersion === PROMISE_PROMPT_VERSION
    ? []
    : [
        `warning: the run used prompt ${promptVersion}, the code now has ${PROMISE_PROMPT_VERSION}; these numbers describe the old prompt`,
      ]),
];

export const rescorePromiseRun = Effect.fn("evals.structuring.promise.rescore")(function* ({
  artifact,
  minConfidence,
}: PromiseRescoreOptions) {
  const { identity, rows } = yield* readJsonFixture(artifact, PromiseRunArtifactSchema);

  const report = promiseReportOf({
    set: identity.set,
    examples: Array.map(promiseExamples(identity.set), (example) => ({
      ...example,
      doorFlagged: Option.getOrElse(
        Option.map(
          Array.findFirst(rows, ({ exampleId }) => exampleId === example.id),
          ({ doorFlagged }) => doorFlagged,
        ),
        () => example.doorFlagged,
      ),
    })),
    rows,
    minConfidence: Option.getOrElse(minConfidence, () => identity.minConfidence),
    productionMinConfidence: identity.minConfidence,
  });

  yield* Console.log(
    Array.join(
      [
        `structuring promise rescore ${artifact}: ${promiseIdentityLine(identity)}`,
        ...promiseVersionWarnings(identity),
        ...renderPromiseReport(report),
        renderPromiseGate(report.gate),
      ],
      "\n",
    ),
  );

  yield* enforcePromiseGate(report.gate);

  return report;
});

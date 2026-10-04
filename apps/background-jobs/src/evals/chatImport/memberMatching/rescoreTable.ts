import type {
  MatchingIdentity,
  MatchingRescoreOptions,
  MemberResult,
  RunMetrics,
} from "#evals/chatImport/memberMatching/types";
import { Array, Number, Option, pipe, Record } from "effect";
import { versionForSplit } from "#evals/chatImport/memberMatching/corpus/index";
import { formatMetric, MATCHING_PRECISION_GATE } from "#evals/chatImport/memberMatching/gates";
import { describeIdentity } from "#evals/chatImport/memberMatching/table";
import { renderColumns } from "#evals/slack/grouping/columns";

interface Rescored {
  readonly result: MemberResult;
  readonly vetoed: boolean;
  readonly missing: boolean;
}

export interface RenderRescoreOptions {
  readonly options: MatchingRescoreOptions;
  readonly identity: MatchingIdentity;
  readonly partnerIdentity: Option.Option<MatchingIdentity>;
  readonly rescored: ReadonlyArray<Rescored>;
  readonly runs: ReadonlyArray<RunMetrics>;
}

const mean = (values: ReadonlyArray<number | null>) => {
  const present = Array.filterMap(values, Option.fromNullable);

  return Array.isNonEmptyReadonlyArray(present) ? Number.sumAll(present) / present.length : null;
};

const inRun = (rescored: ReadonlyArray<Rescored>, run: number) =>
  Array.filter(rescored, (entry) => entry.result.run === run);

const partnerLine = ({ options, partnerIdentity }: RenderRescoreOptions) =>
  Option.match(Option.all({ path: options.partner, identity: partnerIdentity }), {
    onNone: () => "partner none",
    onSome: ({ path, identity }) =>
      `partner ${path} (${identity.classifier}, agreement required, Jev same at least ${options.partnerMinSame})`,
  });

const warnings = ({ identity, rescored }: RenderRescoreOptions) => [
  ...(identity.corpusVersion === versionForSplit(identity.split)
    ? []
    : [
        `warning: the artifact used corpus ${identity.corpusVersion}; guards ran on the current corpus`,
      ]),
  ...(Array.some(rescored, (entry) => entry.missing)
    ? ["warning: some cases are missing from the current corpus and keep their stored answers"]
    : []),
];

const runRows = (input: RenderRescoreOptions) =>
  Array.map(input.runs, (row) => [
    String(row.run),
    formatMetric(row.high?.precision ?? null),
    formatMetric(row.high?.recall ?? null),
    String(row.high?.falsePositives ?? 0),
    formatMetric(row.medium?.precision ?? null),
    formatMetric(row.medium?.recall ?? null),
    String(row.medium?.falsePositives ?? 0),
    String(
      Array.filter(inRun(input.rescored, row.run), (entry) => entry.result.guard !== null).length,
    ),
    String(Array.filter(inRun(input.rescored, row.run), (entry) => entry.vetoed).length),
  ]);

const meanRow = ({ runs }: RenderRescoreOptions) => [
  "mean",
  formatMetric(mean(Array.map(runs, (row) => row.high?.precision ?? null))),
  formatMetric(mean(Array.map(runs, (row) => row.high?.recall ?? null))),
  formatMetric(mean(Array.map(runs, (row) => row.high?.falsePositives ?? null))),
  formatMetric(mean(Array.map(runs, (row) => row.medium?.precision ?? null))),
  formatMetric(mean(Array.map(runs, (row) => row.medium?.recall ?? null))),
  formatMetric(mean(Array.map(runs, (row) => row.medium?.falsePositives ?? null))),
  "",
  "",
];

const guardCounts = ({ rescored }: RenderRescoreOptions) =>
  pipe(
    Array.filterMap(rescored, (entry) => Option.fromNullable(entry.result.guard)),
    Array.groupBy((guard) => guard),
    Record.toEntries,
    Array.map(([guard, hits]) => `${guard} ${hits.length}`),
    Array.join(", "),
  );

const gateLine = ({ options, runs }: RenderRescoreOptions) => {
  const precisions = Array.map(runs, (row) =>
    options.floor === "high" ? (row.high?.precision ?? null) : (row.medium?.precision ?? null),
  );
  const passed = Array.every(
    precisions,
    (precision) => precision !== null && precision >= MATCHING_PRECISION_GATE,
  );

  return `precision at ${options.floor} at least ${MATCHING_PRECISION_GATE} in every run: ${passed ? "PASS" : "FAIL"} (${Array.join(Array.map(precisions, formatMetric), ", ")})`;
};

export const renderRescore = (input: RenderRescoreOptions) =>
  Array.join(
    [
      `rescore ${input.options.artifact}  ${describeIdentity(input.identity)}`,
      `guards ${input.options.guards ? "on" : "off"}  ${partnerLine(input)}`,
      ...warnings(input),
      "",
      ...renderColumns([
        [
          "run",
          "precision@high",
          "recall@high",
          "FP@high",
          "precision@medium",
          "recall@medium",
          "FP@medium",
          "guarded",
          "vetoed",
        ],
        ...runRows(input),
        meanRow(input),
      ]),
      "",
      `guards tripped (all runs): ${guardCounts(input) || "none"}`,
      ...Array.flatMap(input.runs, (row) =>
        Array.filterMap(row.falsePositives, (fp) =>
          Option.liftPredicate(
            `false positive run ${fp.run} ${fp.floor}: ${fp.caseId} ${fp.memberName} got ${fp.picked}, gold ${fp.gold ?? "nobody"}`,
            () => fp.floor === input.options.floor,
          ),
        ),
      ),
      gateLine(input),
    ],
    "\n",
  );

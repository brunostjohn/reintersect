import type { CheckSelection, CheckShard } from "#checks/types";
import { Option } from "effect";

export const shardInputs = (shard: Option.Option<CheckShard>) =>
  Option.match(shard, {
    onNone: () => [],
    onSome: ({ index, count }) => [`--shard=${index}/${count}`],
  });

export const MAX_RELATED_INPUT_CHARS = 100_000;

export const relatedInputsFit = (related: ReadonlyArray<string>) =>
  related.join(" ").length <= MAX_RELATED_INPUT_CHARS;

export const runsRootChecks = (shard: Option.Option<CheckShard>) =>
  Option.match(shard, { onNone: () => true, onSome: ({ index }) => index === 1 });

interface CheckRunGroupsOptions {
  readonly selection: CheckSelection;
  readonly task: string;
  readonly relatedTask: string;
  readonly tests: boolean;
  readonly shard: Option.Option<CheckShard>;
}

export const checkRunGroups = (options: CheckRunGroupsOptions) => {
  const runnable = options.selection.projects.filter((project) => project.scripts[options.task]);
  const fits = relatedInputsFit(options.selection.related);
  const full = runnable.filter(
    (project) => !(options.tests && fits) || options.selection.full.includes(project.name),
  );
  const inputs = shardInputs(options.shard);
  return [
    { task: options.task, projects: full, inputs },
    {
      task: options.relatedTask,
      projects: runnable.filter((project) => !full.includes(project)),
      inputs: [...inputs, ...options.selection.related],
    },
  ].filter((group) => group.projects.length);
};

interface TurboRunOptions {
  readonly task: string;
  readonly serial: boolean;
  readonly dryRun?: boolean;
  readonly projects: readonly string[];
  readonly inputs: readonly string[];
}

export const turboRunArgs = (options: TurboRunOptions) => [
  "exec",
  "turbo",
  "run",
  options.task,
  ...(options.dryRun ? ["--dry=json"] : []),
  "--continue=dependencies-successful",
  ...(options.serial ? ["--concurrency=1", "--log-order=stream"] : []),
  ...options.projects.map((project) => `--filter=${project}`),
  ...(options.inputs.length ? ["--", ...options.inputs] : []),
];

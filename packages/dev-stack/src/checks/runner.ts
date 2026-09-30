import type { CheckShard } from "#checks/types";
import { Option } from "effect";

export const shardInputs = (shard: Option.Option<CheckShard>) =>
  Option.match(shard, {
    onNone: () => [],
    onSome: ({ index, count }) => [`--shard=${index}/${count}`],
  });

export const runsRootChecks = (shard: Option.Option<CheckShard>) =>
  Option.match(shard, { onNone: () => true, onSome: ({ index }) => index === 1 });

interface TurboRunOptions {
  readonly task: string;
  readonly serial: boolean;
  readonly projects: readonly string[];
  readonly inputs: readonly string[];
}

export const turboRunArgs = (options: TurboRunOptions) => [
  "exec",
  "turbo",
  "run",
  options.task,
  "--continue=dependencies-successful",
  ...(options.serial ? ["--concurrency=1"] : []),
  ...options.projects.map((project) => `--filter=${project}`),
  ...(options.inputs.length ? ["--", ...options.inputs] : []),
];

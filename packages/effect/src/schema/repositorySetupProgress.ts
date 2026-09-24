import { Array, Option, Schema } from "effect";

export const REPOSITORY_SETUP_PROGRESS_LIMIT = 4096;

const SETUP_PROGRESS_COMMAND_LIMIT = 200;

export const RepositorySetupProgressStepSchema = Schema.Struct({
  command: Schema.String,
  state: Schema.Literal("running", "completed", "failed"),
  durationMilliseconds: Schema.optional(Schema.NonNegativeInt),
});

export type RepositorySetupProgressStep = typeof RepositorySetupProgressStepSchema.Type;

export const RepositorySetupProgressSchema = Schema.Struct({
  kind: Schema.Literal("repositorySetupProgress"),
  version: Schema.Literal(1),
  durationMilliseconds: Schema.NonNegativeInt,
  steps: Schema.Array(RepositorySetupProgressStepSchema),
});

export type RepositorySetupProgress = typeof RepositorySetupProgressSchema.Type;

export interface RepositorySetupProgressInput {
  readonly durationMilliseconds: number;
  readonly steps: ReadonlyArray<RepositorySetupProgressStep>;
}

const excerpted = ({ command, state, durationMilliseconds }: RepositorySetupProgressStep) => ({
  command: command.slice(0, SETUP_PROGRESS_COMMAND_LIMIT),
  state,
  ...(durationMilliseconds === undefined
    ? {}
    : { durationMilliseconds: Math.max(0, Math.trunc(durationMilliseconds)) }),
});

const bounded = (progress: RepositorySetupProgress): string => {
  const encoded = JSON.stringify(progress);

  return encoded.length <= REPOSITORY_SETUP_PROGRESS_LIMIT || progress.steps.length === 0
    ? encoded
    : bounded({ ...progress, steps: Array.drop(progress.steps, 1) });
};

export const encodeRepositorySetupProgress = ({
  durationMilliseconds,
  steps,
}: RepositorySetupProgressInput) =>
  bounded({
    kind: "repositorySetupProgress",
    version: 1,
    durationMilliseconds: Math.max(0, Math.trunc(durationMilliseconds)),
    steps: Array.map(steps, excerpted),
  });

const parsed = Option.liftThrowable((value: string) => JSON.parse(value) as unknown);

export const decodeRepositorySetupProgress = (summary: string | null | undefined) =>
  Option.fromNullable(summary).pipe(
    Option.filter((value) => value.startsWith("{")),
    Option.flatMap(parsed),
    Option.flatMap(Schema.decodeUnknownOption(RepositorySetupProgressSchema)),
  );

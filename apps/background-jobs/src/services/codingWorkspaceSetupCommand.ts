import type {
  SetupCommandEnvironment,
  WorkspaceSetupStep,
  WorkspaceSetupTarget,
} from "./codingWorkspaceSetupTypes";
import { Buffer } from "node:buffer";
import { createId } from "@paralleldrive/cuid2";
import { redactSecrets } from "@reintersect/effect/utils";
import { Effect, Option, Ref, Schedule, Stream, SynchronizedRef } from "effect";
import { observeCommandSnapshot } from "./codingCommandObservation";
import { COMMAND_RUNNER_PATH } from "./codingCommandRunner";
import { withRepositoryToolchain } from "./codingWorkspaceHelpers";
import { CodingWorkspaceSetupError } from "./codingWorkspaceSetupTypes";
import { OUTPUT_LIMIT } from "./codingWorkspaceTypes";

const SETUP_FAILURE_OUTPUT_LIMIT = 2 * 1024;

interface MakeSetupCommandRunnerOptions {
  readonly target: WorkspaceSetupTarget;
  readonly environment: SetupCommandEnvironment;
  readonly timeoutSeconds: number;
}

export const makeSetupCommandRunner = Effect.fn("codingWorkspaceSetup.makeCommandRunner")(
  function* ({ target, environment, timeoutSeconds }: MakeSetupCommandRunnerOptions) {
    const registry = yield* SynchronizedRef.make<Readonly<Record<string, WorkspaceSetupStep>>>({});
    yield* target.onProgress?.([]) ?? Effect.void;

    const run = Effect.fn("codingWorkspaceSetup.command")((operation: string, command: string) =>
      Effect.gen(function* () {
        const runtimeCommandId = createId();
        const visibleCommand = redactSecrets(command, environment.sensitiveValues);
        const outputCursor = yield* Ref.make(0);
        const accumulatedOutput = yield* Ref.make("");

        const publish = (state: WorkspaceSetupStep["state"]) =>
          Effect.gen(function* () {
            const output = yield* Ref.get(accumulatedOutput);
            const step = { command: visibleCommand, output, state };
            yield* SynchronizedRef.updateEffect(registry, (current) => {
              const next = { ...current, [runtimeCommandId]: step };
              return (target.onProgress?.(Object.values(next)) ?? Effect.void).pipe(
                Effect.as(next),
              );
            });

            return step;
          });

        yield* publish("running");
        return yield* Effect.gen(function* () {
          const scopedCommand = withRepositoryToolchain(target.repositoryId, command);
          const execution = yield* target.sandbox
            .startCommand({
              command: "node",
              args: [
                COMMAND_RUNNER_PATH,
                runtimeCommandId,
                target.repositoryPath,
                Buffer.from(scopedCommand).toString("base64"),
              ],
              environment: {
                ...environment.values,
                REINTERSECT_SENSITIVE_VALUES: Buffer.from(
                  JSON.stringify(environment.sensitiveValues),
                ).toString("base64"),
              },
              ownership: "foreground",
              timeoutMs: timeoutSeconds * 1000,
            })
            .pipe(
              Effect.mapError(
                () =>
                  new CodingWorkspaceSetupError({
                    operation,
                    message: "A setup command couldn't start.",
                  }),
              ),
            );
          const observe = Effect.gen(function* () {
            const cursor = yield* Ref.get(outputCursor);
            const observation = yield* observeCommandSnapshot(
              target.sandbox,
              runtimeCommandId,
              cursor,
            );
            yield* Ref.set(outputCursor, observation.cursor);
            const appended = redactSecrets(
              observation.chunks.map(({ content }) => content).join(""),
              environment.sensitiveValues,
            );
            yield* Ref.update(accumulatedOutput, (existing) =>
              `${existing}${appended}`.slice(-OUTPUT_LIMIT),
            );
            if (appended !== "" && observation.status === null) yield* publish("running");
            if (observation.status !== null) return observation;

            const providerCommand = yield* target.sandbox.getCommand(execution.id);
            yield* Effect.fail(
              new CodingWorkspaceSetupError({
                operation,
                message: "A setup command stopped without reporting a result.",
              }),
            ).pipe(Effect.when(() => providerCommand.status === "finished"));

            return observation;
          });
          const observation = yield* Stream.repeatEffectWithSchedule(
            observe,
            Schedule.spaced("500 millis"),
          ).pipe(
            Stream.filter(({ status }) => status !== null),
            Stream.runHead,
            Effect.flatMap(
              Option.match({
                onNone: () =>
                  Effect.fail(
                    new CodingWorkspaceSetupError({
                      operation,
                      message: "A setup command stopped without reporting a result.",
                    }),
                  ),
                onSome: Effect.succeed,
              }),
            ),
          );
          if (observation.status?.exitCode !== 0) {
            const output = yield* Ref.get(accumulatedOutput);
            return yield* new CodingWorkspaceSetupError({
              operation,
              message: "A setup command failed.",
              command: visibleCommand,
              output: output.slice(-SETUP_FAILURE_OUTPUT_LIMIT),
            });
          }
          const { output } = yield* publish("completed");

          return { output };
        }).pipe(Effect.onError(() => publish("failed")));
      }).pipe(Effect.scoped),
    );

    return { run, steps: SynchronizedRef.get(registry).pipe(Effect.map(Object.values)) };
  },
);

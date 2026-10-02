import { Buffer } from "node:buffer";
import { VercelSandbox } from "@reintersect/effect/services";
import { Duration, Effect, Layer, Schedule } from "effect";
import {
  type CodingCommandObservation,
  CodingSandboxRuntime,
  CodingSandboxRuntimeError,
} from "#exports/services/codingSandboxRuntime";
import { type CommandStatus, observeCommandSnapshot } from "#services/codingCommandObservation";
import { COMMAND_INPUT_PATH, commandDirectory } from "#services/codingCommandRunner";
import { shellQuote } from "#services/codingWorkspaceHelpers";

const runtimeError = (
  operation: "stopSandbox" | "inspectCommand" | "sendCommandInput" | "stopCommand",
  sandboxName: string,
) => new CodingSandboxRuntimeError({ operation, sandboxName });

const runtimeFailure =
  (
    operation: "stopSandbox" | "inspectCommand" | "sendCommandInput" | "stopCommand",
    sandboxName: string,
  ) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    effect.pipe(
      Effect.tapErrorCause((cause) =>
        Effect.logWarning("A coding sandbox runtime operation failed", cause).pipe(
          Effect.annotateLogs({ operation, sandboxName }),
        ),
      ),
      Effect.mapError(() => runtimeError(operation, sandboxName)),
    );

const commandState = (
  status: CommandStatus | null,
  providerFinished: boolean,
): CodingCommandObservation["state"] => {
  if (status?.outputLimitExceeded === true) return "OutputLimitExceeded";
  if (status?.exitCode === 0) return "Completed";
  if (status !== null) return "Failed";
  if (providerFinished) return "Lost";

  return "Running";
};

export const CodingSandboxRuntimeLive = Layer.effect(
  CodingSandboxRuntime,
  Effect.gen(function* () {
    const vercel = yield* VercelSandbox;

    return {
      stopSandbox: (sandboxName: string) =>
        vercel.getSandboxWithoutResume(sandboxName).pipe(
          Effect.flatMap((sandbox) =>
            Effect.all([sandbox.clearCredentialRules, sandbox.stop], {
              discard: true,
              mode: "validate",
            }),
          ),
          runtimeFailure("stopSandbox", sandboxName),
          Effect.scoped,
        ),
      inspectCommand: Effect.fn("codingSandboxRuntime.inspectCommand")(
        ({ sandboxName, commandId, runtimeCommandId, cursor }) =>
          Effect.gen(function* () {
            const sandbox = yield* vercel.getSandboxWithoutResume(sandboxName);
            const providerCommand = yield* sandbox.getCommand(commandId);
            const observation = yield* observeCommandSnapshot(sandbox, runtimeCommandId, cursor);
            const state = commandState(observation.status, providerCommand.status === "finished");

            return {
              state,
              cursor: observation.cursor,
              chunks: observation.chunks,
              outputTruncated: false,
              exitCode: observation.status?.exitCode ?? undefined,
            } satisfies CodingCommandObservation;
          }).pipe(runtimeFailure("inspectCommand", sandboxName), Effect.scoped),
      ),
      sendCommandInput: Effect.fn("codingSandboxRuntime.sendCommandInput")(
        ({ sandboxName, runtimeCommandId, input }) =>
          vercel.getSandboxWithoutResume(sandboxName).pipe(
            Effect.flatMap((sandbox) =>
              sandbox.executeCommand({
                command: `node ${shellQuote(COMMAND_INPUT_PATH)} ${shellQuote(`${commandDirectory(runtimeCommandId)}/stdin.sock`)} ${shellQuote(Buffer.from(input).toString("base64"))}`,
              }),
            ),
            Effect.flatMap((result) =>
              result.exitCode === 0
                ? Effect.void
                : Effect.fail(runtimeError("sendCommandInput", sandboxName)),
            ),
            runtimeFailure("sendCommandInput", sandboxName),
            Effect.retry(
              Schedule.exponential(Duration.millis(100)).pipe(
                Schedule.intersect(Schedule.recurs(5)),
                Schedule.jittered,
              ),
            ),
            Effect.scoped,
          ),
      ),
      stopCommand: Effect.fn("codingSandboxRuntime.stopCommand")(({ sandboxName, commandId }) =>
        vercel.getSandboxWithoutResume(sandboxName).pipe(
          Effect.flatMap((sandbox) => sandbox.getCommand(commandId)),
          Effect.flatMap((command) => command.stop),
          Effect.catchTag("VercelSandboxCommandNotFoundError", () => Effect.void),
          runtimeFailure("stopCommand", sandboxName),
          Effect.scoped,
        ),
      ),
    };
  }),
);

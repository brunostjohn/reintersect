import { Context, Effect, Layer, Schema } from "effect";

export type CodingCommandRuntimeState =
  | "Running"
  | "Completed"
  | "Failed"
  | "Cancelled"
  | "TimedOut"
  | "OutputLimitExceeded"
  | "Lost";

export interface InspectCodingCommandOptions {
  readonly sandboxName: string;
  readonly sessionId: string;
  readonly commandId: string;
  readonly runtimeCommandId: string;
  readonly cursor: number;
}

export interface SendCodingCommandInputOptions {
  readonly sandboxName: string;
  readonly runtimeCommandId: string;
  readonly input: string;
}

export interface StopCodingCommandOptions {
  readonly sandboxName: string;
  readonly commandId: string;
}

export interface CodingCommandOutputChunk {
  readonly cursor: number;
  readonly stream: "Stdout" | "Stderr";
  readonly content: string;
}

export interface CodingCommandObservation {
  readonly state: CodingCommandRuntimeState;
  readonly cursor: number;
  readonly chunks: ReadonlyArray<CodingCommandOutputChunk>;
  readonly outputTruncated: boolean;
  readonly exitCode?: number;
}

export class CodingSandboxRuntimeError extends Schema.TaggedError<CodingSandboxRuntimeError>()(
  "CodingSandboxRuntimeError",
  {
    operation: Schema.Literal("stopSandbox", "inspectCommand", "sendCommandInput", "stopCommand"),
    sandboxName: Schema.String,
  },
) {}

export interface CodingSandboxRuntimeService {
  readonly stopSandbox: (sandboxName: string) => Effect.Effect<void, CodingSandboxRuntimeError>;
  readonly inspectCommand: (
    options: InspectCodingCommandOptions,
  ) => Effect.Effect<CodingCommandObservation, CodingSandboxRuntimeError>;
  readonly sendCommandInput: (
    options: SendCodingCommandInputOptions,
  ) => Effect.Effect<void, CodingSandboxRuntimeError>;
  readonly stopCommand: (
    options: StopCodingCommandOptions,
  ) => Effect.Effect<void, CodingSandboxRuntimeError>;
}

export class CodingSandboxRuntime extends Context.Tag(
  "@reintersect/background-jobs/CodingSandboxRuntime",
)<CodingSandboxRuntime, CodingSandboxRuntimeService>() {
  static readonly Unavailable = Layer.succeed(this, {
    stopSandbox: (sandboxName) =>
      Effect.fail(new CodingSandboxRuntimeError({ operation: "stopSandbox", sandboxName })),
    inspectCommand: ({ sandboxName }) =>
      Effect.fail(new CodingSandboxRuntimeError({ operation: "inspectCommand", sandboxName })),
    sendCommandInput: ({ sandboxName }) =>
      Effect.fail(new CodingSandboxRuntimeError({ operation: "sendCommandInput", sandboxName })),
    stopCommand: ({ sandboxName }) =>
      Effect.fail(new CodingSandboxRuntimeError({ operation: "stopCommand", sandboxName })),
  });
}

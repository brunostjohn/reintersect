import type { CliCapture } from "./types";
import { Effect, Schema } from "effect";
import { ReintersectCliFailedError, ReintersectCliOutputInvalidError } from "./errors";

const LineSchema = Schema.Int.pipe(Schema.positive());

const CheckFindingSchema = Schema.Struct({
  severity: Schema.String,
  code: Schema.String,
  message: Schema.String,
  file: Schema.optional(Schema.String),
  line: Schema.optional(LineSchema),
  column: Schema.optional(LineSchema),
  endLine: Schema.optional(LineSchema),
  endColumn: Schema.optional(LineSchema),
});

const CliErrorReportSchema = Schema.Struct({
  error: Schema.Struct({ tag: Schema.String, message: Schema.String }),
});

export const CheckReportSchema = Schema.Union(
  Schema.Struct({ findings: Schema.Array(CheckFindingSchema) }),
  CliErrorReportSchema,
);

const DeployedVersionSchema = Schema.Struct({
  id: Schema.String,
  number: Schema.Int,
  status: Schema.String,
  target: Schema.String,
  playgroundUrl: Schema.NullOr(Schema.String),
  reconsentRequired: Schema.Boolean,
});

export const DeployReportSchema = Schema.Union(
  Schema.Struct({ version: DeployedVersionSchema }),
  CliErrorReportSchema,
);

export type CheckFinding = typeof CheckFindingSchema.Type;

export type DeployedVersion = typeof DeployedVersionSchema.Type;

export interface DecodeCliReportOptions<A, I> {
  readonly command: "check" | "deploy";
  readonly schema: Schema.Schema<A, I>;
  readonly capture: CliCapture;
}

export const decodeCliReport = <A, I>({ command, schema, capture }: DecodeCliReportOptions<A, I>) =>
  Schema.decodeUnknown(Schema.parseJson(schema))(capture.stdout.trim()).pipe(
    Effect.catchTag("ParseError", () =>
      Effect.fail(
        capture.exitCode === 0
          ? new ReintersectCliOutputInvalidError({ command })
          : new ReintersectCliFailedError({ command, exitCode: capture.exitCode }),
      ),
    ),
  );

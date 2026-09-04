import type { VercelSandboxInstance } from "@reintersect/effect/services";
import { Buffer } from "node:buffer";
import { Effect, Option, Schema } from "effect";
import { commandDirectory } from "#services/codingCommandRunner";
import { shellQuote } from "#services/codingWorkspaceHelpers";

const OutputFrame = Schema.Struct({
  stream: Schema.Literal("stdout", "stderr"),
  data: Schema.String,
});

export const CommandStatus = Schema.Struct({
  error: Schema.optional(Schema.String),
  exitCode: Schema.NullOr(Schema.Int),
  outputLimitExceeded: Schema.optionalWith(Schema.Boolean, { default: () => false }),
  signal: Schema.NullOr(Schema.String),
});

export type CommandStatus = Schema.Schema.Type<typeof CommandStatus>;

interface ObserveCommandFilesOptions {
  readonly cursor: number;
  readonly output: Uint8Array;
  readonly outputOffset?: number;
  readonly status: string | null;
}

interface ObservedOutput {
  readonly cursor: number;
  readonly chunks: ReadonlyArray<{
    readonly cursor: number;
    readonly stream: "Stdout" | "Stderr";
    readonly content: string;
  }>;
}

export const observeCommandFiles = Effect.fn("codingCommand.observeFiles")(function* ({
  cursor,
  output,
  outputOffset = 0,
  status,
}: ObserveCommandFilesOptions) {
  const available = Buffer.from(output).subarray(
    Math.min(Math.max(cursor - outputOffset, 0), output.length),
  );
  const lastNewline = available.lastIndexOf(10);
  const complete = lastNewline < 0 ? Buffer.alloc(0) : available.subarray(0, lastNewline + 1);
  const lines = complete.length === 0 ? [] : complete.toString("utf8").split("\n").slice(0, -1);
  const frames = yield* Effect.forEach(lines, (line) =>
    line === ""
      ? Effect.succeed({ frame: Option.none<Schema.Schema.Type<typeof OutputFrame>>(), line })
      : Schema.decodeUnknown(Schema.parseJson(OutputFrame))(line).pipe(
          Effect.option,
          Effect.tap((frame) =>
            Effect.logWarning("Skipping a malformed command output frame").pipe(
              Effect.when(() => Option.isNone(frame)),
            ),
          ),
          Effect.map((frame) => ({ frame, line })),
        ),
  );
  const observed = frames.reduce<ObservedOutput>(
    (current, { frame, line }) => {
      const nextCursor = current.cursor + Buffer.byteLength(line) + 1;

      return Option.match(frame, {
        onNone: () => ({ cursor: nextCursor, chunks: current.chunks }),
        onSome: (decoded) => ({
          cursor: nextCursor,
          chunks: [
            ...current.chunks,
            {
              cursor: nextCursor,
              stream: decoded.stream === "stderr" ? ("Stderr" as const) : ("Stdout" as const),
              content: Buffer.from(decoded.data, "base64").toString("utf8"),
            },
          ],
        }),
      });
    },
    {
      cursor,
      chunks: [],
    },
  );
  const decodedStatus =
    status === null ? null : yield* Schema.decodeUnknown(Schema.parseJson(CommandStatus))(status);

  return { ...observed, status: decodedStatus };
});

const SNAPSHOT_DELIMITER = "\n===\n";

export const observeCommandSnapshot = Effect.fn("codingCommand.observeSnapshot")(function* (
  sandbox: VercelSandboxInstance,
  runtimeCommandId: string,
  cursor: number,
) {
  const directory = commandDirectory(runtimeCommandId);
  const snapshot = yield* sandbox.executeCommand({
    command: `tail -c +${cursor + 1} -- ${shellQuote(`${directory}/output.ndjson`)} 2>/dev/null | base64 -w0; printf '\\n===\\n'; cat -- ${shellQuote(`${directory}/status.json`)} 2>/dev/null; exit 0`,
  });
  const [encodedOutput = "", statusText = ""] = snapshot.stdout.split(SNAPSHOT_DELIMITER);
  const output = Buffer.from(encodedOutput.trim(), "base64");
  const status = statusText.trim() === "" ? null : statusText;

  return yield* observeCommandFiles({ cursor, output, outputOffset: cursor, status });
});

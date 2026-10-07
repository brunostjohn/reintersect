import { Array, Chunk, Duration, Effect, identity, Ref, Stream } from "effect";
import { logAndIgnoreFailure } from "#utils/logAndIgnoreFailure";
import { redactSecrets } from "#utils/redactSecrets";

export const HARNESS_STDERR_TAIL_LINES = 20;
export const HARNESS_STDERR_LINE_CHARS = 500;
export const HARNESS_STDERR_LINES_PER_MINUTE = 60;

const TRUNCATED_MARKER = "…";

export const redactStderrLine = (line: string, sensitiveValues: ReadonlyArray<string>) => {
  const redacted = redactSecrets(line, sensitiveValues);

  return redacted.length > HARNESS_STDERR_LINE_CHARS
    ? `${redacted.slice(0, HARNESS_STDERR_LINE_CHARS)}${TRUNCATED_MARKER}`
    : redacted;
};

export interface WatchBridgeStderrOptions {
  readonly stderr: ReadableStream<Uint8Array>;
  readonly sensitiveValues: ReadonlyArray<string>;
  readonly annotations: Readonly<Record<string, string>>;
}

export const watchBridgeStderr = Effect.fn("vercelSandbox.harnessSession.watchStderr")(function* ({
  stderr,
  sensitiveValues,
  annotations,
}: WatchBridgeStderrOptions) {
  const tail = yield* Ref.make<ReadonlyArray<string>>([]);

  const reportTail = Ref.get(tail).pipe(
    Effect.flatMap((lines) =>
      Effect.logWarning("The harness bridge closed its stderr", { stderrTail: lines }).pipe(
        Effect.unless(() => Array.isEmptyReadonlyArray(lines)),
      ),
    ),
  );

  yield* Stream.fromReadableStream({ evaluate: () => stderr, onError: identity }).pipe(
    Stream.decodeText(),
    Stream.splitLines,
    Stream.filter((line) => line.trim().length > 0),
    Stream.map((line) => redactStderrLine(line, sensitiveValues)),
    Stream.tap((line) =>
      Ref.update(tail, (lines) =>
        Array.takeRight(Array.append(lines, line), HARNESS_STDERR_TAIL_LINES),
      ),
    ),
    Stream.rechunk(1),
    Stream.throttle({
      cost: Chunk.size,
      units: HARNESS_STDERR_LINES_PER_MINUTE,
      duration: Duration.minutes(1),
      strategy: "enforce",
    }),
    Stream.runForEach((line) => Effect.logWarning("The harness bridge wrote to stderr", { line })),
    Effect.ensuring(reportTail),
    logAndIgnoreFailure({ label: "Failed to read the harness bridge stderr" }),
    Effect.annotateLogs(annotations),
  );
});

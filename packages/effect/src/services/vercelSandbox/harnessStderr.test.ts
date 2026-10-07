import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, HashMap, Logger, Option } from "effect";
import {
  HARNESS_STDERR_LINE_CHARS,
  HARNESS_STDERR_LINES_PER_MINUTE,
  HARNESS_STDERR_TAIL_LINES,
  redactStderrLine,
  watchBridgeStderr,
} from "./harnessStderr";

const CREDENTIAL = "sk-ant-oat01-real-subscription-token";

const LINE_MESSAGE = "The harness bridge wrote to stderr";
const TAIL_MESSAGE = "The harness bridge closed its stderr";

interface CapturedLog {
  readonly message: unknown;
  readonly annotations: Readonly<Record<string, unknown>>;
}

const streamOf = (text: string) =>
  new ReadableStream<Uint8Array>({
    start: (controller) => {
      controller.enqueue(new TextEncoder().encode(text));
      controller.close();
    },
  });

const watch = (text: string) => {
  const logs: Array<CapturedLog> = [];
  const collect = Logger.make(({ message, annotations }) => {
    logs.push({ message, annotations: Object.fromEntries(HashMap.toEntries(annotations)) });
  });

  return watchBridgeStderr({
    stderr: streamOf(text),
    sensitiveValues: [CREDENTIAL],
    annotations: { conversationId: "conversation-1", streamId: "stream-1" },
  }).pipe(Effect.provide(Logger.replace(Logger.defaultLogger, collect)), Effect.as(logs));
};

const fieldsLogged = (logs: ReadonlyArray<CapturedLog>, text: string) =>
  Array.filterMap(logs, ({ message }) => {
    const [logged, fields] = Array.ensure(message);

    return logged === text ? Option.some(fields) : Option.none();
  });

describe("redactStderrLine", () => {
  it("hides known credentials and secret assignments", () => {
    expect(redactStderrLine(`token=${CREDENTIAL} failed`, [CREDENTIAL])).toBe(
      "token=[Redacted] failed",
    );
    expect(redactStderrLine("Authorization: Bearer abc.def", [])).not.toContain("abc.def");
  });

  it("caps a long line after redacting it", () => {
    const capped = redactStderrLine("x".repeat(HARNESS_STDERR_LINE_CHARS * 2), []);

    expect(capped).toHaveLength(HARNESS_STDERR_LINE_CHARS + 1);
    expect(capped.endsWith("…")).toBe(true);
  });
});

describe("watchBridgeStderr", () => {
  it.effect("logs each redacted line with the turn annotations", () =>
    Effect.gen(function* () {
      const logs = yield* watch(
        `[harness:claude-code:error] uncaught exception: listen EADDRINUSE 0.0.0.0:3198\nkey=${CREDENTIAL}\n`,
      );

      expect(fieldsLogged(logs, LINE_MESSAGE)).toStrictEqual([
        { line: "[harness:claude-code:error] uncaught exception: listen EADDRINUSE 0.0.0.0:3198" },
        { line: "key=[Redacted]" },
      ]);
      expect(logs[0]?.annotations).toMatchObject({
        conversationId: "conversation-1",
        streamId: "stream-1",
      });
    }),
  );

  it.effect("caps the line rate and reports the last lines when stderr closes", () =>
    Effect.gen(function* () {
      const total = HARNESS_STDERR_LINES_PER_MINUTE + 10;
      const logs = yield* watch(Array.makeBy(total, (index) => `line ${index}`).join("\n"));

      expect(fieldsLogged(logs, LINE_MESSAGE)).toHaveLength(HARNESS_STDERR_LINES_PER_MINUTE);
      expect(fieldsLogged(logs, TAIL_MESSAGE)).toStrictEqual([
        {
          stderrTail: Array.makeBy(
            HARNESS_STDERR_TAIL_LINES,
            (index) => `line ${total - HARNESS_STDERR_TAIL_LINES + index}`,
          ),
        },
      ]);
    }),
  );

  it.effect("stays quiet when the bridge wrote nothing", () =>
    Effect.gen(function* () {
      const logs = yield* watch("");

      expect(logs).toStrictEqual([]);
    }),
  );
});

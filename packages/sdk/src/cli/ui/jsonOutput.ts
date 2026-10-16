import type { CliOutputShape, LogEntryView } from "./types";
import { Console, Effect } from "effect";
import { plainOutput } from "./plainOutput";

const CHECK_FAILED_TAG = "CliCheckFailedError";

const emit = (value: unknown) => Console.log(JSON.stringify(value));

const logJson = (entry: LogEntryView) => ({
  ...entry,
  receivedAt: entry.receivedAt.toISOString(),
});

export const jsonOutput: CliOutputShape = {
  ...plainOutput,
  mode: "json",
  message: (text) => Console.error(text),
  login: (prompt, awaiting) =>
    Console.error(`Open ${prompt.verificationUri} and check the code ${prompt.userCode}.`).pipe(
      Effect.zipRight(awaiting),
    ),
  signedIn: (summary) => emit(summary),
  report: ({ json }) => emit(json),
  table: ({ rows }) => emit(rows),
  logs: Effect.succeed({
    push: (entries) => Effect.forEach(entries, (entry) => emit(logJson(entry)), { discard: true }),
    follow: Effect.void,
  }),
  findings: ({ findings }) => emit({ findings }),
  failure: (text, tag) =>
    tag === CHECK_FAILED_TAG ? Console.error(text) : emit({ error: { tag, message: text } }),
};

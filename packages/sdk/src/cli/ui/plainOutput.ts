import type { CliOutputShape, DevPanel, LogStream, Tone } from "./types";
import { Array, Console, Effect, Ref } from "effect";
import {
  buildFailedText,
  findingsSummary,
  formatFinding,
  formatLogEntry,
  formatTable,
} from "./plainText";

const say = (text: string, tone: Tone = "info") =>
  tone === "error" ? Console.error(text) : Console.log(text);

const plainDevPanel = Effect.gen(function* () {
  const connectedBefore = yield* Ref.make(false);

  return {
    building: Console.log("Building your app…"),
    buildFailed: (messages) => Console.error(buildFailedText(messages)),
    synced: (app, first) =>
      first
        ? Console.log(
            `${app.created ? "Created" : "Using"} your dev app ${app.slug}.\nPlayground: ${app.playgroundUrl}`,
          )
        : Console.log("Synced the manifest and reloaded."),
    localServer: (origin) => Console.log(`Your local app is listening on ${origin}`),
    relay: (state) =>
      state === "connected"
        ? Ref.getAndSet(connectedBefore, true).pipe(
            Effect.flatMap((again) =>
              Console.log(
                again ? "Reconnected." : "Connected. Deliveries now reach your local app.",
              ),
            ),
          )
        : Effect.when(
            Console.log("Lost the connection to Reintersect. Reconnecting…"),
            () => state === "reconnecting",
          ).pipe(Effect.asVoid),
    delivery: ({ type, status, durationMs, failure }) =>
      Effect.when(
        Console.error(`${type} failed in your local app: ${failure}`),
        () => failure !== undefined,
      ).pipe(Effect.zipRight(Console.log(`${type} ${status} in ${durationMs} ms`))),
    notice: say,
  } satisfies DevPanel;
});

const plainLogStream: LogStream = {
  push: (entries) =>
    Effect.forEach(entries, (entry) => Console.log(formatLogEntry(entry)), { discard: true }),
  follow: Console.log("Waiting for new logs. Press Ctrl+C to stop."),
};

export const plainOutput: CliOutputShape = {
  mode: "plain",
  message: say,
  login: (prompt, awaiting) =>
    Console.log(`Open this link to sign in:\n\n  ${prompt.verificationUri}\n`).pipe(
      Effect.zipRight(
        Console.log(`Check that the page shows ${prompt.userCode}, then approve it.`),
      ),
      Effect.zipRight(awaiting),
    ),
  signedIn: ({ workspace, email, file }) =>
    Console.log(`Signed in to ${workspace} as ${email}.\nSaved your sign-in to ${file}`),
  tasks: (_spec, run) => run({ run: (_id, effect) => effect, skip: () => Effect.void }),
  report: ({ title, fields, notes }) =>
    Effect.forEach(
      [title, ...Array.map(fields, ({ label, value }) => `${label}: ${value}`), ...notes],
      (line) => Console.log(line),
      { discard: true },
    ),
  table: (table) => Console.log(table.rows.length === 0 ? table.empty : formatTable(table)),
  logs: Effect.succeed(plainLogStream),
  dev: plainDevPanel,
  findings: (report) =>
    Effect.forEach(report.findings, (finding) => Console.log(formatFinding(finding)), {
      discard: true,
    }).pipe(Effect.zipRight(Console.log(findingsSummary(report)))),
  failure: (text) => Console.error(text),
};

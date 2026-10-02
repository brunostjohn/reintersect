import { parseArgs } from "node:util";
import { Array, Console, Effect, ParseResult, pipe, Schema } from "effect";
import { BenchUsageError, causeMessage } from "./errors.ts";
import { resolveStorage } from "./storage.ts";

const USAGE = `Usage:
  node bench/pageLoad.ts --preview <url> [--local <url>] [--storage <state.json>] [--runs 3]
                         [--ready <css selector>] [--out <dir>] [--headed]
  node bench/pageLoad.ts --login --preview <url> [--storage <state.json>]

--storage holds session cookies and defaults to bench-results/preview-state.json in this package.`;

const HttpUrl = Schema.URL.pipe(
  Schema.filter((url) => url.protocol === "http:" || url.protocol === "https:", {
    message: () => "Expected an http or https URL",
  }),
);

const BenchArgsSchema = Schema.Struct({
  login: Schema.optionalWith(Schema.Boolean, { default: () => false }),
  preview: HttpUrl,
  local: Schema.optionalWith(HttpUrl, { as: "Option" }),
  storage: Schema.optionalWith(Schema.NonEmptyTrimmedString, { as: "Option" }),
  runs: Schema.optionalWith(Schema.NumberFromString.pipe(Schema.int(), Schema.positive()), {
    default: () => 3,
  }),
  ready: Schema.optionalWith(Schema.NonEmptyTrimmedString, { as: "Option" }),
  out: Schema.optionalWith(Schema.NonEmptyTrimmedString, { as: "Option" }),
  headed: Schema.optionalWith(Schema.Boolean, { default: () => false }),
});

export const benchArgs = Effect.try({
  try: () =>
    parseArgs({
      args: pipe(
        process.argv.slice(2),
        Array.dropWhile((argument) => argument === "--"),
      ),
      strict: true,
      options: {
        login: { type: "boolean" },
        preview: { type: "string" },
        local: { type: "string" },
        storage: { type: "string" },
        runs: { type: "string" },
        ready: { type: "string" },
        out: { type: "string" },
        headed: { type: "boolean" },
      },
    }).values,
  catch: (cause) => new BenchUsageError({ message: causeMessage(cause) }),
}).pipe(
  Effect.flatMap((values) => Schema.decodeUnknown(BenchArgsSchema)(values)),
  Effect.catchTag("ParseError", (error) =>
    Effect.fail(new BenchUsageError({ message: ParseResult.TreeFormatter.formatErrorSync(error) })),
  ),
  Effect.tapErrorTag("BenchUsageError", () => Console.error(USAGE)),
  Effect.flatMap((decoded) =>
    resolveStorage(decoded.storage).pipe(Effect.map((storage) => ({ ...decoded, storage }))),
  ),
);

export type BenchArgs = Effect.Effect.Success<typeof benchArgs>;

import type { ChannelKindCommand } from "#evals/chatImport/channelKind/types";
import { Array, Either, Option, ParseResult, Record, Schema } from "effect";
import { parseEvalFlags } from "#evals/flags";

export const CHANNEL_KIND_USAGE =
  "channel-kind validate | channel-kind run [--runs=<1..5>] [--model=<id>] [--out=<run.json>]";

export class ChannelKindArgsError extends Schema.TaggedError<ChannelKindArgsError>()(
  "ChannelKindArgsError",
  { message: Schema.String },
) {}

const RunFlagsSchema = Schema.Struct({
  runs: Schema.optionalWith(Schema.NumberFromString.pipe(Schema.int(), Schema.between(1, 5)), {
    default: () => 3,
  }),
  model: Schema.optionalWith(Schema.NonEmptyTrimmedString, { as: "Option" }),
  out: Schema.optionalWith(Schema.NonEmptyTrimmedString, { as: "Option" }),
});

const argsError = (message: string) =>
  new ChannelKindArgsError({ message: `${message}. Usage: ${CHANNEL_KIND_USAGE}` });

const parseRun = (tokens: ReadonlyArray<string>) => {
  const { positionals, flags } = parseEvalFlags(tokens);

  if (Array.isNonEmptyReadonlyArray(positionals)) {
    return Either.left(argsError(`run takes no positional arguments, got ${positionals[0]}`));
  }

  return Either.mapBoth(
    Schema.decodeUnknownEither(RunFlagsSchema, { onExcessProperty: "error", errors: "all" })(
      Record.fromEntries(flags),
    ),
    {
      onLeft: (error) =>
        argsError(`Invalid flags\n${ParseResult.TreeFormatter.formatErrorSync(error)}`),
      onRight: ({ runs, model, out }): ChannelKindCommand => ({
        _tag: "run",
        flags: { runs, model: Option.getOrNull(model), out: Option.getOrNull(out) },
      }),
    },
  );
};

export const parseChannelKindCommand = (
  paths: ReadonlyArray<string>,
): Either.Either<ChannelKindCommand, ChannelKindArgsError> => {
  const [subcommand, ...tokens] = paths;

  if (subcommand === "validate") {
    return Array.isNonEmptyReadonlyArray(tokens)
      ? Either.left(argsError("validate takes no arguments"))
      : Either.right({ _tag: "validate" });
  }
  if (subcommand === "run") return parseRun(tokens);

  return Either.left(argsError(`Unknown channel-kind command "${subcommand ?? ""}"`));
};

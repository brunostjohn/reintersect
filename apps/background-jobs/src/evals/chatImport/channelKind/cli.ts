import { Effect, Either, Option } from "effect";
import { CHANNEL_KIND_USAGE, parseChannelKindCommand } from "#evals/chatImport/channelKind/args";
import { runChannelKindEval, validateChannelKindCorpus } from "#evals/chatImport/channelKind/run";

export { CHANNEL_KIND_USAGE };

export const CHANNEL_KIND_COMMAND = "channel-kind";

export const channelKindCommandWithoutModel = (paths: readonly string[]) =>
  Either.match(parseChannelKindCommand(paths), {
    onLeft: (error) => Option.some(Effect.fail(error)),
    onRight: (parsed) =>
      parsed._tag === "validate" ? Option.some(validateChannelKindCorpus) : Option.none(),
  });

export const channelKindCommandWithModel = (paths: readonly string[]) =>
  Option.flatMap(Either.getRight(parseChannelKindCommand(paths)), (parsed) =>
    parsed._tag === "run" ? Option.some(runChannelKindEval(parsed.flags)) : Option.none(),
  );

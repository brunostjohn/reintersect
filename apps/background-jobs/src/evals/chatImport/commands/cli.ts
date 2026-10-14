import { TypeSafe } from "@reintersect/effect/services";
import { Console, Effect, Either, Option, pipe } from "effect";
import {
  CHANNEL_KIND_COMMAND,
  CHANNEL_KIND_USAGE,
  channelKindCommandWithModel,
  channelKindCommandWithoutModel,
} from "#evals/chatImport/channelKind/cli";
import { MEMBER_MATCHING_USAGE, parseMatchingCommand } from "#evals/chatImport/memberMatching/args";
import { compareMatchingArtifacts } from "#evals/chatImport/memberMatching/compare";
import { validateMatchingSplits } from "#evals/chatImport/memberMatching/corpus/index";
import { rescoreMatchingArtifact } from "#evals/chatImport/memberMatching/rescore";
import {
  runOfflineMatchingEval,
  runOnlineMatchingEval,
} from "#evals/chatImport/memberMatching/run";
import {
  REPLY_CHAINS_USAGE,
  replyChainsCommandWithModel,
  replyChainsCommandWithoutModel,
} from "#evals/chatImport/replyChains/cli";

const MATCHING_COMMAND = "matching";

export const CHAT_IMPORT_EVAL_USAGE = `chat-import: ${MEMBER_MATCHING_USAGE} | ${REPLY_CHAINS_USAGE} | ${CHANNEL_KIND_USAGE}`;

const matchingWithoutModel = (paths: ReadonlyArray<string>) =>
  Either.match(parseMatchingCommand(paths), {
    onLeft: (error) => Option.some(Effect.fail(error)),
    onRight: (parsed) => {
      if (parsed._tag === "validate") {
        return Option.some(Console.log(JSON.stringify(validateMatchingSplits(), null, 2)));
      }
      if (parsed._tag === "rescore") {
        return Option.some(
          rescoreMatchingArtifact(parsed.options).pipe(Effect.flatMap(Console.log)),
        );
      }
      if (parsed._tag === "compare") {
        return Option.some(
          compareMatchingArtifacts(parsed.options).pipe(Effect.flatMap(Console.log)),
        );
      }
      if (!parsed.options.offline) return Option.none();

      return Option.some(runOfflineMatchingEval(parsed.options));
    },
  });

const matchingWithModel = (paths: ReadonlyArray<string>) =>
  pipe(
    Either.getRight(parseMatchingCommand(paths)),
    Option.flatMap((parsed) =>
      parsed._tag === "run" ? Option.some(parsed.options) : Option.none(),
    ),
    Option.filter((options) => !options.offline),
    Option.map((options) => runOnlineMatchingEval(options).pipe(Effect.provide(TypeSafe.Default))),
  );

export const chatImportCommandWithoutModel = (command: string, paths: readonly string[]) => {
  if (command === MATCHING_COMMAND) return matchingWithoutModel(paths);
  if (command === CHANNEL_KIND_COMMAND) return channelKindCommandWithoutModel(paths);

  return replyChainsCommandWithoutModel(command, paths);
};

export const chatImportCommandWithModel = (command: string, paths: readonly string[]) => {
  if (command === MATCHING_COMMAND) return matchingWithModel(paths);
  if (command === CHANNEL_KIND_COMMAND) return channelKindCommandWithModel(paths);

  return replyChainsCommandWithModel(command, paths);
};

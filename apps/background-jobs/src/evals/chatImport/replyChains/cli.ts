import { TypeSafe } from "@reintersect/effect/services";
import { Console, Effect, Either, Option } from "effect";
import { parseReplyChainsCommand, REPLY_CHAINS_USAGE } from "#evals/chatImport/replyChains/args";
import {
  compareReplyChainRuns,
  rescoreReplyChainRun,
} from "#evals/chatImport/replyChains/artifacts";
import { runReplyChainOfflineCheck } from "#evals/chatImport/replyChains/offline";
import { runReplyChainEval } from "#evals/chatImport/replyChains/run";

export { REPLY_CHAINS_USAGE };

const REPLY_CHAINS_COMMAND = "reply-chains";

export const replyChainsCommandWithoutModel = (command: string, paths: readonly string[]) => {
  if (command !== REPLY_CHAINS_COMMAND) return Option.none();

  return Either.match(parseReplyChainsCommand(paths), {
    onLeft: (error) => Option.some(Effect.fail(error)),
    onRight: (parsed) => {
      if (parsed._tag === "compare") {
        return Option.some(compareReplyChainRuns(parsed).pipe(Effect.flatMap(Console.log)));
      }
      if (parsed._tag === "rescore") {
        return Option.some(rescoreReplyChainRun(parsed).pipe(Effect.flatMap(Console.log)));
      }

      return parsed.flags.offline
        ? Option.some(runReplyChainOfflineCheck(parsed.flags.seed))
        : Option.none();
    },
  });
};

export const replyChainsCommandWithModel = (command: string, paths: readonly string[]) => {
  if (command !== REPLY_CHAINS_COMMAND) return Option.none();

  return Option.flatMap(Either.getRight(parseReplyChainsCommand(paths)), (parsed) =>
    parsed._tag === "run" && !parsed.flags.offline
      ? Option.some(runReplyChainEval(parsed.flags).pipe(Effect.provide(TypeSafe.Default)))
      : Option.none(),
  );
};

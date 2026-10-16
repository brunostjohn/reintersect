import { Prompt } from "@effect/cli";
import { Effect, Redacted } from "effect";
import { CliInputError } from "./errors";
import { NodePlatform } from "./nodePlatform";

const TRAILING_NEWLINE = /\r?\n$/u;

export const readSecretValue = Effect.fn("cli.prompt.secret")(function* (key: string) {
  const platform = yield* NodePlatform;

  const value = platform.stdinIsTTY
    ? Redacted.value(yield* Prompt.run(Prompt.password({ message: `Value for ${key}` })))
    : (yield* platform.readStdin).replace(TRAILING_NEWLINE, "");

  if (value === "") {
    return yield* new CliInputError({
      detail: `The value for ${key} is empty. Type it at the prompt or pipe it in.`,
    });
  }

  return Redacted.make(value);
});

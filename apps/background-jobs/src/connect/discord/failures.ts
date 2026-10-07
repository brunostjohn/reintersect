import type { DiscordError } from "@reintersect/effect/errors";
import type { DiscordThreadLockedError } from "#connect/discord/types";
import { Effect } from "effect";
import { DISCORD_THREAD_LOCKED_CODE } from "#connect/discord/types";

export const ignoreDiscordFailure =
  (label: string, context: Readonly<Record<string, string>>) =>
  <A, R>(effect: Effect.Effect<A, DiscordError | DiscordThreadLockedError, R>) =>
    effect.pipe(
      Effect.asVoid,
      Effect.catchTags({
        DiscordRequestError: ({ operation, reason, code }) =>
          Effect.logWarning(label, { ...context, operation, reason, code }),
        DiscordNotConfiguredError: ({ credential }) =>
          Effect.logWarning(label, { ...context, credential }),
        DiscordThreadLockedError: () =>
          Effect.logWarning(label, { ...context, reason: DISCORD_THREAD_LOCKED_CODE }),
      }),
    );

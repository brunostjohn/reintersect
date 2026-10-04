import type { ChatImportFailureCode } from "#chatImport/types";
import { DiscordNotConfiguredError, DiscordRequestError } from "@reintersect/effect/errors";
import { Match } from "effect";
import { failureCodeFor } from "#chatImport/runState";

export const isRetryableDiscordError = ({ reason }: DiscordRequestError) =>
  reason === "rateLimited" || reason === "unavailable";

export const discordRequestFailureCode = ({ reason }: DiscordRequestError) =>
  Match.value(reason).pipe(
    Match.whenOr("notFound", "forbidden", (): ChatImportFailureCode => "botRemoved"),
    Match.when("rateLimited", (): ChatImportFailureCode => "rateLimited"),
    Match.when("unavailable", (): ChatImportFailureCode => "providerUnavailable"),
    Match.orElse((): ChatImportFailureCode => "internal"),
  );

export const discordSnapshotFailureCode = (error: unknown) =>
  Match.value(error).pipe(
    Match.when(Match.instanceOf(DiscordRequestError), discordRequestFailureCode),
    Match.when(
      Match.instanceOf(DiscordNotConfiguredError),
      (): ChatImportFailureCode => "internal",
    ),
    Match.orElse(failureCodeFor),
  );

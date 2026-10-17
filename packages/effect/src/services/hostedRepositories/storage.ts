import type { CodeStorage } from "#services/codeStorage/index";
import { Config, Context, Effect, Option } from "effect";
import { HostedRepositoryProviderUnavailableError } from "./errors";
import { codeStorageNamespace } from "./naming";

export class HostedRepositoryStorage extends Context.Tag(
  "@reintersect/effect/services/HostedRepositoryStorage",
)<HostedRepositoryStorage, Option.Option<CodeStorage>>() {}

export const requireCodeStorage = Effect.gen(function* () {
  const storage = yield* HostedRepositoryStorage;

  return yield* Option.match(storage, {
    onNone: () =>
      Effect.fail(
        new HostedRepositoryProviderUnavailableError({
          provider: "CodeStorage",
          message: "code.storage is not configured in this environment",
        }),
      ),
    onSome: Effect.succeed,
  });
});

export const codeStorageAvailable = Effect.map(HostedRepositoryStorage, Option.isSome);

export const currentCodeStorageNamespace = Config.string("APP_ENV").pipe(
  Config.withDefault("development"),
  Config.map(codeStorageNamespace),
  Effect.orElseSucceed(() => "development"),
);

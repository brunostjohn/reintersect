import { Effect, Layer } from "effect";
import { CodeStorage } from "#services/codeStorage/index";
import { HostedRepositories } from "./service";

export const CodeStorageWhenConfigured = CodeStorage.Default.pipe(
  Layer.catchAll((error) =>
    Layer.effectDiscard(
      Effect.if(error.reason === "missing", {
        onTrue: () =>
          Effect.logInfo("code.storage is not configured; hosted repositories use GitHub only"),
        onFalse: () =>
          Effect.logError("code.storage is misconfigured; hosted repositories use GitHub only", {
            reason: error.reason,
          }),
      }),
    ),
  ),
);

export const HostedRepositoriesLive = HostedRepositories.Default.pipe(
  Layer.provide(CodeStorageWhenConfigured),
);

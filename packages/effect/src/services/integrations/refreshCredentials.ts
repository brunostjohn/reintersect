import type { IntegrationProvider } from "@reintersect/database";
import type { Duration } from "effect";
import type { IntegrationAdapter } from "#services/integrations/adapters/index";
import type { IntegrationSpecificsWithoutDBKeys } from "#types/integrations";
import { Effect, Option } from "effect";
import { IntegrationAdapterError, IntegrationRefreshRejectedCause } from "#errors/index";
import { pushComposioToken } from "#services/integrations/composioSync";
import { recordRefreshFailure, updateSpecifics } from "#services/integrations/persistCredentials";
import { readConnection } from "#services/integrations/readConnection";
import {
  isRefreshContended,
  refreshContended,
  withRefreshLock,
} from "#services/integrations/refreshLock";
import { logAndIgnoreFailure } from "#utils/logAndIgnoreFailure";

export interface RefreshCredentialsOptions<P extends IntegrationProvider> {
  readonly memberId: string;
  readonly provider: P;
  readonly adapter: IntegrationAdapter<P>;
  readonly connectionId: string;
  readonly specifics: IntegrationSpecificsWithoutDBKeys<P>;
  readonly horizon?: Duration.Duration;
}

interface SyncComposioOptions {
  readonly composioConnectedAccountId: string | null;
  readonly accessToken: string;
}

const syncComposio = ({ composioConnectedAccountId, accessToken }: SyncComposioOptions) =>
  Option.match(Option.fromNullable(composioConnectedAccountId), {
    onNone: () => Effect.void,
    onSome: (id) =>
      pushComposioToken({ composioConnectedAccountId: id, accessToken }).pipe(
        logAndIgnoreFailure({ label: "integrations.refreshCredentials.pushComposioToken" }),
      ),
  });

const refreshRejected = (error: IntegrationAdapterError) =>
  new IntegrationAdapterError({
    cause: new IntegrationRefreshRejectedCause({ originalError: error.cause.originalError }),
  });

export const refreshCredentials = Effect.fn("integrations.refreshCredentials")(function* <
  P extends IntegrationProvider,
>({ memberId, provider, adapter, connectionId, specifics, horizon }: RefreshCredentialsOptions<P>) {
  const refreshUnderLock = Effect.gen(function* () {
    const current = yield* readConnection({ memberId, provider });

    if (Option.isNone(current)) return { connectionId, specifics, refreshed: false };

    const stillStale = yield* adapter.needsRefresh(current.value.specifics, horizon);

    if (!stillStale) {
      return {
        connectionId: current.value.id,
        specifics: current.value.specifics,
        refreshed: false,
      };
    }

    const exchangeThenPersist = Effect.gen(function* () {
      const outcome = yield* adapter.refreshTokenIfExpired(current.value.specifics, horizon).pipe(
        Effect.catchTag("IntegrationAdapterError", (error) =>
          error.cause._tag === "IntegrationProviderRejectedGrantCause"
            ? recordRefreshFailure({ memberId, provider }).pipe(
                logAndIgnoreFailure({
                  label: "integrations.refreshCredentials.recordRefreshFailure",
                }),
                Effect.andThen(Effect.fail(refreshRejected(error))),
              )
            : Effect.fail(error),
        ),
      );

      yield* updateSpecifics({
        connectionId: current.value.id,
        provider,
        specifics: outcome.specifics,
      }).pipe(Effect.when(() => outcome.refreshed));

      return outcome;
    });

    const outcome = yield* Effect.uninterruptible(exchangeThenPersist);

    if (!outcome.refreshed) {
      return { connectionId: current.value.id, specifics: outcome.specifics, refreshed: false };
    }

    yield* syncComposio({
      composioConnectedAccountId: current.value.composioConnectedAccountId,
      accessToken: outcome.specifics.accessToken,
    });

    return { connectionId: current.value.id, specifics: outcome.specifics, refreshed: true };
  });

  const rereadOrFail = Effect.gen(function* () {
    const current = yield* readConnection({ memberId, provider });

    if (Option.isNone(current)) return yield* refreshContended();

    const stillStale = yield* adapter.needsRefresh(current.value.specifics, horizon);

    if (stillStale) return yield* refreshContended();

    return { connectionId: current.value.id, specifics: current.value.specifics, refreshed: false };
  });

  return yield* withRefreshLock({ provider, memberId }, refreshUnderLock).pipe(
    Effect.catchTag("IntegrationProviderError", (error) =>
      isRefreshContended(error) ? rereadOrFail : Effect.fail(error),
    ),
  );
});

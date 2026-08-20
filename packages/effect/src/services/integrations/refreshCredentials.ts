import type { IntegrationProvider } from "@reintersect/database";
import type { IntegrationAdapter } from "#services/integrations/adapters/index";
import type { IntegrationSpecificsWithoutDBKeys } from "#types/integrations";
import { Effect, Option } from "effect";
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

export const refreshCredentials = Effect.fn("integrations.refreshCredentials")(function* <
  P extends IntegrationProvider,
>({ memberId, provider, adapter, connectionId, specifics }: RefreshCredentialsOptions<P>) {
  const refreshUnderLock = Effect.gen(function* () {
    const current = yield* readConnection({ memberId, provider });

    if (Option.isNone(current)) return { connectionId, specifics };

    const stillStale = yield* adapter.needsRefresh(current.value.specifics);

    if (!stillStale) {
      return { connectionId: current.value.id, specifics: current.value.specifics };
    }

    const exchangeThenPersist = Effect.gen(function* () {
      const outcome = yield* adapter.refreshTokenIfExpired(current.value.specifics).pipe(
        Effect.tapError(() =>
          recordRefreshFailure({ memberId, provider }).pipe(
            logAndIgnoreFailure({
              label: "integrations.refreshCredentials.recordRefreshFailure",
            }),
          ),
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
      return { connectionId: current.value.id, specifics: outcome.specifics };
    }

    yield* syncComposio({
      composioConnectedAccountId: current.value.composioConnectedAccountId,
      accessToken: outcome.specifics.accessToken,
    });

    return { connectionId: current.value.id, specifics: outcome.specifics };
  });

  const rereadOrFail = Effect.gen(function* () {
    const current = yield* readConnection({ memberId, provider });

    if (Option.isNone(current)) return yield* refreshContended();

    const stillStale = yield* adapter.needsRefresh(current.value.specifics);

    if (stillStale) return yield* refreshContended();

    return { connectionId: current.value.id, specifics: current.value.specifics };
  });

  return yield* withRefreshLock({ provider, memberId }, refreshUnderLock).pipe(
    Effect.catchTag("IntegrationProviderError", (error) =>
      isRefreshContended(error) ? rereadOrFail : Effect.fail(error),
    ),
  );
});

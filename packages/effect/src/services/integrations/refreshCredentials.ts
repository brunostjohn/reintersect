import type { IntegrationProvider } from "@reintersect/database";
import type { Duration } from "effect";
import type { IntegrationAdapter } from "#services/integrations/adapters/index";
import type { IntegrationSpecificsWithoutDBKeys } from "#types/integrations";
import { Effect, Option } from "effect";
import { syncComposioToken } from "#services/integrations/composioSync";
import { isRejectedGrant, refreshRejected } from "#services/integrations/failures";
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
        Effect.catchIf(isRejectedGrant, (error) =>
          recordRefreshFailure({ memberId, provider }).pipe(
            logAndIgnoreFailure({
              label: "integrations.refreshCredentials.recordRefreshFailure",
            }),
            Effect.andThen(Effect.fail(refreshRejected(error))),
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
      return { connectionId: current.value.id, specifics: outcome.specifics, refreshed: false };
    }

    yield* syncComposioToken(
      current.value.composioConnectedAccountId,
      outcome.specifics.accessToken,
    );

    return { connectionId: current.value.id, specifics: outcome.specifics, refreshed: true };
  });

  const rereadOrFail = Effect.gen(function* () {
    const current = yield* readConnection({ memberId, provider });

    if (Option.isNone(current)) return yield* refreshContended();

    const stillStale = yield* adapter.needsRefresh(current.value.specifics, horizon);

    if (stillStale) return yield* refreshContended();

    return { connectionId: current.value.id, specifics: current.value.specifics, refreshed: false };
  });

  return yield* withRefreshLock({ provider, subject: memberId }, refreshUnderLock).pipe(
    Effect.catchIf(isRefreshContended, () => rereadOrFail),
  );
});
